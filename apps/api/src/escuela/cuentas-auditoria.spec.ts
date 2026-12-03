import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import type { UsuarioActual } from '../auth/tipos';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AulaController } from './aula.controller';
import { evaluarConsentimiento } from './dominio/consentimiento';
import { DocentesService } from './docentes.service';
import { LmsService } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * CUENTAS-F1 — cada prueba de aquí cierra un hallazgo de la auditoría del
 * 02-12-2026 sobre la cuenta propia del alumno.
 */

const admin = { id: 'adm', rol: 'ADMIN', email: 'a@b.c', tenantId: 't1' } as UsuarioActual;

describe('Usuarios no salta la firma del tutor', () => {
  function armar(destino: Record<string, unknown>) {
    const prisma = {
      usuario: {
        findFirst: jest.fn().mockResolvedValue({ id: 'u-al', tenantId: 't1', ...destino }),
        update: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    return { prisma, svc: new UsuariosService(prisma as never) };
  }

  it('no reactiva la cuenta de un alumno', async () => {
    const { prisma, svc } = armar({ rol: 'ALUMNO', alumnoId: 'al-1', activo: false });
    await expect(
      svc.actualizar(admin, 't1', 'u-al', { activo: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('no le cambia el rol a la cuenta de un alumno', async () => {
    const { svc } = armar({ rol: 'ALUMNO', alumnoId: 'al-1', activo: true });
    await expect(
      svc.actualizar(admin, 't1', 'u-al', { rol: 'DOCENTE' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sí la puede apagar', async () => {
    const { prisma, svc } = armar({ rol: 'ALUMNO', alumnoId: 'al-1', activo: true });
    await svc.actualizar(admin, 't1', 'u-al', { activo: false } as never);
    expect(prisma.usuario.update).toHaveBeenCalled();
  });
});

describe('La baja del alumno corta su sesión', () => {
  function auth(usuario: unknown) {
    const prisma = { usuario: { findUnique: jest.fn().mockResolvedValue(usuario) } };
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'u-al' }) };
    return new AuthService(prisma as never, jwt as never, { get: () => '' } as never, {} as never);
  }

  it('un ALUMNO dado de baja ya no pasa el guard', async () => {
    const svc = auth({ id: 'u-al', rol: 'ALUMNO', activo: true, alumnoId: 'al-1', alumno: { activo: false } });
    await expect(svc.validarToken('t')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('un ALUMNO sin ficha (borrada) tampoco', async () => {
    const svc = auth({ id: 'u-al', rol: 'ALUMNO', activo: true, alumnoId: null, alumno: null });
    await expect(svc.validarToken('t')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('un ALUMNO activo sí', async () => {
    const svc = auth({ id: 'u-al', rol: 'ALUMNO', activo: true, alumnoId: 'al-1', alumno: { activo: true } });
    await expect(svc.validarToken('t')).resolves.toMatchObject({ alumnoId: 'al-1' });
  });
});

describe('Una firma vieja no tapa la nueva', () => {
  it('con dos firmas vivas gana la del aviso vigente', () => {
    const base = {
      proposito: 'CUENTA_ALUMNO' as const,
      estado: 'OTORGADO' as const,
      medio: 'PORTAL_TUTOR' as const,
      tutorPuedeConsentir: true,
    };
    const v = evaluarConsentimiento('CUENTA_ALUMNO', { hash: 'nuevo' }, [
      { ...base, avisoHash: 'viejo' },
      { ...base, avisoHash: 'nuevo' },
    ]);
    expect(v.permitido).toBe(true);
  });
});

describe('Entregas, comentarios y el detalle del curso', () => {
  function montar(rol: UsuarioActual['rol'], extra: Partial<UsuarioActual> = {}) {
    const prisma = {
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ grupoId: 'g-1' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'hijo-1' }]),
      },
      tarea: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({ cursoId: 'c-1', curso: { grupoId: 'g-1' } }),
      },
      curso: { findFirst: jest.fn().mockResolvedValue({ id: 'c-1' }) },
      usuario: { findUnique: jest.fn().mockResolvedValue({ alumnoId: 'otro', tutorId: 'tut-1' }) },
      excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null) },
      entrega: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({ id: 'e-1' }),
      },
      comentarioTarea: { findMany: jest.fn().mockResolvedValue([]) },
      relacionTutorAlumno: { findUnique: jest.fn().mockResolvedValue({ id: 'r' }) },
      docenteCurso: { findFirst: jest.fn() },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const lms = new LmsService(prisma as never);
    const familia = new PortalFamiliaService(null as never, null as never, null as never);
    jest.spyOn(familia, 'resolverTutorId').mockReturnValue('tut-1');
    jest.spyOn(lms, 'gruposDelTutor').mockResolvedValue(['g-1']);
    const ctrl = new AulaController(lms, prisma as never, familia, new DocentesService(prisma as never), {} as never);
    const quien = { id: 'u-x', rol, email: 'x@y.mx', tenantId: 't1', ...extra } as UsuarioActual;
    return { prisma, lms, ctrl, quien };
  }

  it('la segunda llave de LmsService frena a un alumno con otra ficha', async () => {
    const { lms } = montar('ALUMNO');
    await expect(
      lms.entregar('ta-1', 'al-1', { usuarioId: 'u-x', rol: 'ALUMNO' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('volver a pulsar «entregado» no mueve la fecha de una entrega que ya existe', async () => {
    const { prisma, ctrl, quien } = montar('ALUMNO', { alumnoId: 'al-1' });
    prisma.usuario.findUnique.mockResolvedValue({ alumnoId: 'al-1' });
    prisma.entrega.findUnique.mockResolvedValue({ id: 'e-1', enviadaEn: new Date('2026-11-01') });
    const r = await ctrl.entregar('t1', 'ta-1', quien, {} as never);
    expect(r).toMatchObject({ id: 'e-1' });
    expect(prisma.entrega.upsert).not.toHaveBeenCalled();
  });

  it('familia y alumno leen los comentarios sin correos', async () => {
    const { prisma, ctrl, quien } = montar('ALUMNO', { alumnoId: 'al-1' });
    await ctrl.comentarios('t1', 'ta-1', quien);
    const sel = prisma.comentarioTarea.findMany.mock.calls[0][0].include;
    expect(sel.autorUsuario.select).not.toHaveProperty('email');
    expect(sel.autorTutor.select).not.toHaveProperty('email');
  });

  it('un TUTOR solo recibe las entregas de sus hijos en el detalle del curso', async () => {
    const { prisma, ctrl, quien } = montar('TUTOR', { tutorId: 'tut-1' });
    await ctrl.curso('t1', 'c-1', quien);
    const entregas = prisma.curso.findFirst.mock.calls[0][0].include.tareas.include.entregas;
    expect(entregas.where).toEqual({ alumnoId: { in: ['hijo-1'] } });
    expect(entregas.select.observacionBorrador).toBeUndefined();
  });

  it('un comentario vacío o enorme se rechaza', async () => {
    const { lms } = montar('ALUMNO');
    await expect(lms.comentar('ta-1', '   ', {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(lms.comentar('ta-1', 'x'.repeat(1001), {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
