import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import {
  JustificantesService,
  MAX_DIAS_TUTOR,
  MAX_DIAS_VENTANILLA,
} from './justificantes.service';
import { hoyEnZona } from './dominio/zona-escolar';

const TENANT = 't1';
const HOY = hoyEnZona({ zona: 'America/Mexico_City' });
const mas = (d: number) =>
  new Date(Date.parse(`${HOY}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

const recepcion: UsuarioActual = {
  id: 'u-recep',
  email: 'recepcion@x.mx',
  rol: 'RECEPCION',
  tenantId: TENANT,
};
const mama: UsuarioActual = {
  id: 'u-mama',
  email: 'mama@x.mx',
  rol: 'TUTOR',
  tenantId: TENANT,
  tutorId: 'tu1',
};

function prismaMock(over: Record<string, any> = {}) {
  return {
    alumno: { findFirst: jest.fn().mockResolvedValue({ id: 'a1', tenantId: TENANT }) },
    tutor: { findFirst: jest.fn().mockResolvedValue({ id: 'tu1' }) },
    relacionTutorAlumno: {
      findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
    },
    notificacion: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    justificante: {
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'j1',
          creadoEn: new Date('2026-09-06T12:00:00Z'),
          alumno: { persona: { nombre: 'Renata' } },
          ...data,
        }),
      ),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({}),
    },
    ...over,
  };
}

const svc = (prisma: any) => new JustificantesService(prisma as never);

const base = { alumnoId: 'a1', motivo: 'Varicela' };

describe('registrar — validación básica', () => {
  it('rechaza el rango al revés', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: '2026-09-10',
        hasta: '2026-09-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una fecha que no es del calendario', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: '10/09/2026',
        hasta: '2026-09-10',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige motivo: un justificante en blanco no sirve dentro de seis meses', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        alumnoId: 'a1',
        motivo: '   ',
        desde: HOY,
        hasta: HOY,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un alumno de otro plantel', async () => {
    const prisma = prismaMock({ alumno: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(
      svc(prisma).registrar(TENANT, recepcion, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('guarda las fechas como día de calendario, no como instante', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: '2026-09-01',
      hasta: '2026-09-03',
    });
    const data = prisma.justificante.create.mock.calls[0][0].data;
    expect(data.desde.toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(data.hasta.toISOString()).toBe('2026-09-03T00:00:00.000Z');
    expect(r.dias).toBe(3); // «hasta» es inclusivo
    expect(data.registradoPorId).toBe('u-recep');
  });

  it('descarta avisos INASISTENCIA ya PENDIENTE del rango justificado', async () => {
    const prisma = prismaMock();
    await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: '2026-09-01',
      hasta: '2026-09-02',
    });
    expect(prisma.notificacion.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        tipo: 'INASISTENCIA',
        estado: 'PENDIENTE',
        claveUnica: {
          in: ['inasistencia:a1:2026-09-01', 'inasistencia:a1:2026-09-02'],
        },
      },
      data: {
        estado: 'DESCARTADO',
        error: 'Justificado: la familia o el colegio avisó la ausencia',
      },
    });
  });
});

describe('la ventanilla', () => {
  it('puede cubrir un periodo largo: detrás hay un papel firmado', async () => {
    const prisma = prismaMock();
    await expect(
      svc(prisma).registrar(TENANT, recepcion, {
        ...base,
        desde: mas(-30),
        hasta: mas(-30 + MAX_DIAS_VENTANILLA - 1),
      }),
    ).resolves.toBeDefined();
  });

  it('pero no un rango infinito', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, recepcion, {
        ...base,
        desde: HOY,
        hasta: mas(MAX_DIAS_VENTANILLA),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('puede atribuirlo al tutor que llamó', async () => {
    const prisma = prismaMock();
    await svc(prisma).registrar(TENANT, recepcion, {
      ...base,
      desde: HOY,
      hasta: HOY,
      tutorId: 'tu1',
    });
    expect(prisma.justificante.create.mock.calls[0][0].data.tutorId).toBe('tu1');
  });
});

describe('el tutor desde el portal', () => {
  it('puede avisar de hoy: es el caso masivo y por eso existe la ruta', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).registrar(TENANT, mama, {
      ...base,
      desde: HOY,
      hasta: mas(1),
    });
    expect(r.tutorId).toBe('tu1');
    expect(prisma.justificante.create.mock.calls[0][0].data.registradoPorId).toBe('u-mama');
  });

  it('puede avisar de ayer: la mamá que no abrió el portal a las siete', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, { ...base, desde: mas(-1), hasta: mas(-1) }),
    ).resolves.toBeDefined();
  });

  it('no puede borrar faltas de la semana pasada', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, { ...base, desde: mas(-7), hasta: mas(-7) }),
    ).rejects.toThrow(/desde ayer en adelante/);
  });

  it(`no puede cubrir más de ${MAX_DIAS_TUTOR} días: un curso entero no se apaga desde el portal`, async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, {
        ...base,
        desde: HOY,
        hasta: mas(MAX_DIAS_TUTOR),
      }),
    ).rejects.toThrow(/habla con el colegio/);
  });

  it('no puede justificar al hijo de otra familia', async () => {
    const prisma = prismaMock({
      relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue([{ alumnoId: 'otro' }]) },
    });
    await expect(
      svc(prisma).registrar(TENANT, mama, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no puede firmarlo a nombre de otro tutor', async () => {
    await expect(
      svc(prismaMock()).registrar(TENANT, mama, {
        ...base,
        desde: HOY,
        hasta: HOY,
        tutorId: 'tu-otro',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sin expediente de familia vinculado no puede nada', async () => {
    const suelto: UsuarioActual = { ...mama, tutorId: null };
    await expect(
      svc(prismaMock()).registrar(TENANT, suelto, { ...base, desde: HOY, hasta: HOY }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('listar', () => {
  it('el tutor solo ve los de sus hijos, aunque no filtre', async () => {
    const prisma = prismaMock({
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }, { alumnoId: 'a2' }]),
      },
    });
    await svc(prisma).listar(TENANT, mama);
    expect(prisma.justificante.findMany.mock.calls[0][0].where.alumnoId).toEqual({
      in: ['a1', 'a2'],
    });
  });

  it('el tutor que pregunta por un alumno ajeno se lleva un 403', async () => {
    await expect(svc(prismaMock()).listar(TENANT, mama, { alumnoId: 'ajeno' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('el personal del colegio no lleva restricción de alumno', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, recepcion);
    expect(prisma.justificante.findMany.mock.calls[0][0].where.alumnoId).toBeUndefined();
  });

  it('el rango filtra por COBERTURA, que es lo que pregunta la escuela', async () => {
    const prisma = prismaMock();
    await svc(prisma).listar(TENANT, recepcion, { desde: '2026-09-01', hasta: '2026-09-30' });
    const where = prisma.justificante.findMany.mock.calls[0][0].where;
    // Se solapa con el rango: empieza antes del fin y acaba después del inicio.
    expect(where.desde.lte.toISOString()).toBe('2026-09-30T00:00:00.000Z');
    expect(where.hasta.gte.toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });
});

describe('quitar', () => {
  const existente = (over: Record<string, any> = {}) => ({
    id: 'j1',
    alumnoId: 'a1',
    desde: new Date('2026-09-01T00:00:00Z'),
    hasta: new Date('2026-09-02T00:00:00Z'),
    motivo: 'Varicela',
    registradoPorId: 'u-recep',
    tutorId: null,
    creadoEn: new Date('2026-09-01T10:00:00Z'),
    alumno: { persona: { nombre: 'Renata' } },
    ...over,
  });

  it('no existe, 404', async () => {
    await expect(svc(prismaMock()).quitar(TENANT, recepcion, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('el tutor no borra el que puso el colegio', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente()),
      },
    });
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toThrow(/Solo el colegio/);
    expect(prisma.justificante.delete).not.toHaveBeenCalled();
  });

  it('el tutor sí borra el suyo', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ registradoPorId: 'u-mama' })),
      },
    });
    const r = await svc(prisma).quitar(TENANT, mama, 'j1');
    expect(r.quitado).toBe(true);
    expect(prisma.justificante.delete).toHaveBeenCalledWith({ where: { id: 'j1' } });
  });

  it('el tutor no toca el de otra familia', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ alumnoId: 'ajeno' })),
      },
    });
    await expect(svc(prisma).quitar(TENANT, mama, 'j1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la ventanilla borra cualquiera', async () => {
    const prisma = prismaMock({
      justificante: {
        ...prismaMock().justificante,
        findFirst: jest.fn().mockResolvedValue(existente({ registradoPorId: 'u-mama' })),
      },
    });
    await expect(svc(prisma).quitar(TENANT, recepcion, 'j1')).resolves.toMatchObject({
      quitado: true,
    });
  });
});

describe('JustificantesService.buscarAlumnos (recepción sin padrón, 04-12-2026)', () => {
  const armarBusqueda = () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'a1' }]),
      alumno: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'a1', persona: { nombre: 'Ana' }, grupo: { nombre: '3°A' }, tutores: [{ tutorId: 't1', parentesco: 'MADRE', tutor: { id: 't1', nombre: 'Martha' } }] },
        ]),
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { JustificantesService: S } = require('./justificantes.service');
    return { prisma, svc: new S(prisma as never) };
  };

  it('con menos de 2 letras no busca', async () => {
    const { svc, prisma } = armarBusqueda();
    await expect(svc.buscarAlumnos('t1', 'a')).resolves.toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('devuelve solo nombre, grupo y tutores por nombre', async () => {
    const { svc, prisma } = armarBusqueda();
    const r = await svc.buscarAlumnos('t1', 'ana');
    expect(r).toHaveLength(1);
    const select = prisma.alumno.findMany.mock.calls[0][0].select;
    expect(Object.keys(select).sort()).toEqual(['grupo', 'id', 'persona', 'tutores']);
    expect(select.persona).toEqual({ select: { nombre: true } });
    expect(select.tutores.select.tutor).toEqual({ select: { id: true, nombre: true } });
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 't1' });
  });
});
