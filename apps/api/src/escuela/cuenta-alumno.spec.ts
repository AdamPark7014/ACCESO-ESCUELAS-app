import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { AulaController } from './aula.controller';
import { ConsentimientoService } from './consentimiento.service';
import { CuentaAlumnoService } from './cuenta-alumno.service';
import { DocentesService } from './docentes.service';
import { LmsService } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * CUENTAS-F1 — cuenta propia del alumno. Lo que se prueba: que un menor no
 * tiene cuenta sin la firma de su tutor, que la cuenta se apaga cuando ya nadie
 * la autoriza, y que con su sesión el alumno ve y entrega SOLO lo suyo.
 */

const AVISO = { id: 'av-1', hash: 'h1' };

function firma(over: Record<string, unknown> = {}) {
  return {
    proposito: 'CUENTA_ALUMNO',
    estado: 'OTORGADO',
    medio: 'PORTAL_TUTOR',
    avisoHash: 'h1',
    tutor: { relaciones: [{ puedeConsentir: true }] },
    ...over,
  };
}

function prismaMock(opts: { firmas?: unknown[]; usuario?: unknown; correoOcupado?: boolean } = {}) {
  return {
    avisoPrivacidad: { findFirst: jest.fn().mockResolvedValue(AVISO) },
    consentimiento: { findMany: jest.fn().mockResolvedValue(opts.firmas ?? []) },
    alumno: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'al-1',
        activo: true,
        nivel: 'SECUNDARIA',
        grupoId: 'g-1',
        persona: { nombre: 'Ana Pérez' },
        usuario: opts.usuario ?? null,
      }),
      findUnique: jest.fn().mockResolvedValue({
        nivel: 'SECUNDARIA',
        usuario: opts.usuario ?? null,
      }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    usuario: {
      findUnique: jest
        .fn()
        .mockResolvedValue(opts.correoOcupado ? { id: 'otro', alumnoId: null } : null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'u-al', ...data })),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'u-al', ...data })),
    },
  };
}

function servicio(prisma: ReturnType<typeof prismaMock>) {
  const consentimientos = new ConsentimientoService(prisma as never);
  return { consentimientos, cuentas: new CuentaAlumnoService(prisma as never, consentimientos) };
}

const ALTA = { email: 'Ana.Perez@Colegio.mx', password: 'contraseña-larga' };

describe('CuentaAlumnoService.abrir', () => {
  it('no abre la cuenta de un menor sin la firma CUENTA_ALUMNO', async () => {
    const prisma = prismaMock({ firmas: [firma({ proposito: 'LMS' })] });
    await expect(servicio(prisma).cuentas.abrir('t1', 'al-1', ALTA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('con la firma, crea la cuenta ALUMNO ligada a la ficha y no devuelve la contraseña', async () => {
    const prisma = prismaMock({ firmas: [firma()] });
    const r = await servicio(prisma).cuentas.abrir('t1', 'al-1', ALTA);
    expect(r.estado).toBe('CREADA');
    const data = prisma.usuario.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      email: 'ana.perez@colegio.mx',
      rol: 'ALUMNO',
      tenantId: 't1',
      alumnoId: 'al-1',
      nombre: 'Ana Pérez',
    });
    expect(data.passwordHash).not.toBe(ALTA.password);
    expect(prisma.usuario.create.mock.calls[0][0].select).not.toHaveProperty('passwordHash');
  });

  it('rechaza un correo que ya usa otra cuenta', async () => {
    const prisma = prismaMock({ firmas: [firma()], correoOcupado: true });
    await expect(servicio(prisma).cuentas.abrir('t1', 'al-1', ALTA)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('no abre una segunda cuenta si ya hay una activa', async () => {
    const prisma = prismaMock({
      firmas: [firma()],
      usuario: { id: 'u-al', activo: true, email: 'x@y.mx' },
    });
    await expect(servicio(prisma).cuentas.abrir('t1', 'al-1', ALTA)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('pide una contraseña de al menos 10 caracteres', async () => {
    const prisma = prismaMock({ firmas: [firma()] });
    await expect(
      servicio(prisma).cuentas.abrir('t1', 'al-1', { email: 'a@b.mx', password: 'corta' }),
    ).rejects.toThrow('10');
  });
});

describe('ConsentimientoService.sincronizarCuentaAlumno', () => {
  it('apaga la cuenta cuando ya ningún tutor la autoriza', async () => {
    const prisma = prismaMock({
      firmas: [firma({ estado: 'REVOCADO' })],
      usuario: { id: 'u-al', activo: true },
    });
    const viva = await servicio(prisma).consentimientos.sincronizarCuentaAlumno('al-1');
    expect(viva).toBe(false);
    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 'u-al' },
      data: { activo: false },
    });
  });

  it('la deja viva si otro tutor sigue autorizando', async () => {
    const prisma = prismaMock({
      firmas: [firma({ estado: 'REVOCADO' }), firma()],
      usuario: { id: 'u-al', activo: true },
    });
    expect(await servicio(prisma).consentimientos.sincronizarCuentaAlumno('al-1')).toBe(true);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });
});

describe('Aula con sesión de ALUMNO', () => {
  const alumno = {
    id: 'u-al',
    rol: 'ALUMNO',
    email: 'ana@colegio.mx',
    tenantId: 't1',
    alumnoId: 'al-1',
  } as UsuarioActual;

  function montar() {
    const prisma = {
      alumno: { findFirst: jest.fn().mockResolvedValue({ grupoId: 'g-1' }) },
      tarea: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({ cursoId: 'c-1', curso: { grupoId: 'g-1' } }),
      },
      curso: { findFirst: jest.fn().mockResolvedValue({ id: 'c-1', tareas: [] }) },
      // Bloque 3: sus clases salen de sus inscripciones (aquí, la del curso c-1).
      inscripcionSeccion: { findMany: jest.fn().mockResolvedValue([{ cursoId: 'c-1' }]) },
      usuario: { findUnique: jest.fn().mockResolvedValue({ alumnoId: 'al-1' }) },
      excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null) },
      entrega: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(({ create }) => Promise.resolve({ id: 'e-1', ...create })),
      },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: { findFirst: jest.fn() },
    };
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      new PortalFamiliaService(null as never, null as never, null as never),
      new DocentesService(prisma as never), {} as never,
    );
    return { prisma, ctrl };
  }

  it('el detalle del curso trae solo SUS entregas, no las del grupo', async () => {
    const { prisma, ctrl } = montar();
    await ctrl.curso('t1', 'c-1', alumno);
    const args = prisma.curso.findFirst.mock.calls[0][0];
    // Bloque 3: el curso tiene que ser uno en el que está inscrito, no «uno de su grupo».
    expect(args.where).toMatchObject({ id: 'c-1', AND: [{ id: { in: ['c-1'] } }] });
    expect(args.include.tareas.include.entregas.where).toEqual({ alumnoId: { in: ['al-1'] } });
    // Y sin la nota en borrador: lo no publicado no sale hacia el alumno.
    expect(args.include.tareas.include.entregas.select.calificacionBorrador).toBeUndefined();
    expect(args.include.tareas.include.entregas.select.calificacion).toBe(true);
  });

  it('entrega por sí mismo aunque el cuerpo no diga a quién', async () => {
    const { prisma, ctrl } = montar();
    await ctrl.entregar('t1', 'ta-1', alumno, {} as never);
    expect(prisma.entrega.upsert.mock.calls[0][0].create).toMatchObject({
      tareaId: 'ta-1',
      alumnoId: 'al-1',
      registradaPorId: 'u-al',
    });
  });

  it('no puede entregar por un compañero', async () => {
    const { prisma, ctrl } = montar();
    await expect(ctrl.entregar('t1', 'ta-1', alumno, { alumnoId: 'al-2' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.entrega.upsert).not.toHaveBeenCalled();
  });

  it('no ve tareas de un grupo que no es el suyo', async () => {
    const { prisma, ctrl } = montar();
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-9', curso: { grupoId: 'g-9' } });
    await expect(ctrl.comentarios('t1', 'ta-9', alumno)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('Universidad (CUENTAS-F1)', () => {
  it('abre la cuenta sin firma de tutor: el alumno es mayor de edad', async () => {
    const prisma = prismaMock({ firmas: [] });
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'al-u',
      activo: true,
      nivel: 'UNIVERSIDAD',
      grupoId: 'g-u',
      persona: { nombre: 'Luis Ramos' },
      usuario: null,
    });
    const r = await servicio(prisma).cuentas.abrir('t1', 'al-u', ALTA);
    expect(r.estado).toBe('CREADA');
  });

  it('no vincula a la familia con un alumno de universidad', async () => {
    const { FamiliasService } = await import('./familias.service');
    const prisma = {
      familia: { findFirst: jest.fn().mockResolvedValue({ id: 'fam1', tenantId: 't1' }) },
      tutor: { findFirst: jest.fn().mockResolvedValue({ id: 'tut1' }) },
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'al-u', familiaId: 'fam1', nivel: 'UNIVERSIDAD' }),
      },
      relacionTutorAlumno: { create: jest.fn() },
    };
    const svc = new FamiliasService(prisma as never, {} as never);
    await expect(
      svc.vincularAlumno('t1', 'fam1', { tutorId: 'tut1', alumnoId: 'al-u', parentesco: 'Padre' } as never),
    ).rejects.toThrow('universidad');
    expect(prisma.relacionTutorAlumno.create).not.toHaveBeenCalled();
  });
});
