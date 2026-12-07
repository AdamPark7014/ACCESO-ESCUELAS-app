import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { ResumenService } from './resumen.service';

function prismaMock() {
  return {
    tutor: { findFirst: jest.fn(), count: jest.fn() },
    relacionTutorAlumno: { findMany: jest.fn() },
    alumno: { count: jest.fn(), findMany: jest.fn() },
    cargoPlataforma: { count: jest.fn() },
    asistenciaMarcaje: { count: jest.fn() },
    tenant: { findUnique: jest.fn().mockResolvedValue({ alumnosContratados: null }) },
  };
}

function docentesMock(
  parcial: { grupoIdsVigentes?: jest.Mock } = {},
) {
  return {
    grupoIdsVigentes: parcial.grupoIdsVigentes ?? jest.fn().mockResolvedValue([]),
  };
}

function actor(
  parcial: Partial<UsuarioActual> & Pick<UsuarioActual, 'id' | 'rol'>,
): UsuarioActual {
  return {
    email: 'a@b.c',
    nombre: 'Test',
    tenantId: 't1',
    tutorId: null,
    ...parcial,
  };
}

describe('ResumenService (alcance)', () => {
  it('bloque 4: avisa (sin bloquear) cuando los activos rebasan lo contratado', async () => {
    const prisma = prismaMock();
    prisma.alumno.count.mockResolvedValue(61);
    prisma.tutor.count.mockResolvedValue(0);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.asistenciaMarcaje.count.mockResolvedValue(0);
    prisma.tenant.findUnique.mockResolvedValue({ alumnosContratados: 60 });
    const svc = new ResumenService(prisma as never, docentesMock() as never);
    const out = await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }));
    expect(out).toMatchObject({ alumnos: 61, alumnosContratados: 60, excedeContratados: true });
    prisma.tenant.findUnique.mockResolvedValue({ alumnosContratados: 61 });
    expect(await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }))).toMatchObject({ excedeContratados: false });
  });

  it('ADMIN cuenta todo el tenant, sin filtrar por familia', async () => {
    const prisma = prismaMock();
    prisma.alumno.count.mockResolvedValue(12);
    prisma.tutor.count.mockResolvedValue(8);
    prisma.cargoPlataforma.count.mockResolvedValue(3);
    prisma.asistenciaMarcaje.count.mockResolvedValue(5);
    const svc = new ResumenService(prisma as never, docentesMock() as never);

    const out = await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }));

    expect(out).toEqual({
      alumnos: 12,
      tutores: 8,
      cargosPendientes: 3,
      marcajesHoy: 5,
      alumnosContratados: null,
      excedeContratados: false,
    });
    // B-20: «Alumnos» son los inscritos; las bajas no cuentan.
    expect(prisma.alumno.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', activo: true },
    });
    expect(prisma.tutor.count).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
    expect(prisma.cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', estado: 'PENDIENTE' },
    });
    expect(prisma.relacionTutorAlumno.findMany).not.toHaveBeenCalled();
  });

  it('DOCENTE solo cuenta alumnos de sus grupos vigentes', async () => {
    const prisma = prismaMock();
    const docentes = docentesMock({
      grupoIdsVigentes: jest.fn().mockResolvedValue(['g1']),
    });
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-aula' }]);
    prisma.alumno.count.mockResolvedValue(1);
    prisma.tutor.count.mockResolvedValue(40);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.asistenciaMarcaje.count.mockResolvedValue(2);
    const svc = new ResumenService(prisma as never, docentes as never);

    const out = await svc.obtener('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    expect(out.alumnos).toBe(1);
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', grupoId: { in: ['g1'] }, activo: true },
      }),
    );
    expect(prisma.alumno.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', activo: true, id: { in: ['al-aula'] } },
    });
    expect(prisma.cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', estado: 'PENDIENTE', alumnoId: { in: ['al-aula'] } },
    });
  });

  it('DOCENTE con `soloMios` cuenta los grupos donde DA clase, no los que ve por titular', async () => {
    const prisma = prismaMock();
    const grupoIdsVigentes = jest.fn().mockResolvedValue(['g-da', 'g-titular']);
    const grupoIdsQueDa = jest.fn().mockResolvedValue(['g-da']);
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-1' }, { id: 'al-2' }]);
    prisma.alumno.count.mockResolvedValue(2);
    prisma.tutor.count.mockResolvedValue(0);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.asistenciaMarcaje.count.mockResolvedValue(0);
    const svc = new ResumenService(
      prisma as never,
      { grupoIdsVigentes, grupoIdsQueDa } as never,
    );

    const solo = await svc.obtener('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }), { soloMios: true });

    expect(solo.alumnos).toBe(2);
    expect(grupoIdsQueDa).toHaveBeenCalledWith('t1', 'u-doc');
    expect(grupoIdsVigentes).not.toHaveBeenCalled();
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', grupoId: { in: ['g-da'] }, activo: true },
      }),
    );

    // Sin el parámetro, lo de siempre: lo que da y lo que ve por su papel.
    await svc.obtener('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));
    expect(grupoIdsVigentes).toHaveBeenCalledTimes(1);
  });

  it('`soloMios` no cambia nada para quien no es docente', async () => {
    const prisma = prismaMock();
    prisma.alumno.count.mockResolvedValue(7);
    prisma.tutor.count.mockResolvedValue(0);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.asistenciaMarcaje.count.mockResolvedValue(0);
    const grupoIdsQueDa = jest.fn();
    const svc = new ResumenService(prisma as never, { grupoIdsVigentes: jest.fn(), grupoIdsQueDa } as never);

    const out = await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }), { soloMios: true });

    expect(out.alumnos).toBe(7);
    expect(grupoIdsQueDa).not.toHaveBeenCalled();
  });

  it('TUTOR solo cuenta hijos, tutores de su familia, cargos y marcajes de esos alumnos', async () => {
    const prisma = prismaMock();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut-1', familiaId: 'fam-1', tenantId: 't1' });
    prisma.relacionTutorAlumno.findMany.mockResolvedValue([{ alumnoId: 'al-hijo' }]);
    prisma.alumno.count.mockResolvedValue(1);
    prisma.tutor.count.mockResolvedValue(2);
    prisma.cargoPlataforma.count.mockResolvedValue(1);
    prisma.asistenciaMarcaje.count.mockResolvedValue(1);
    const svc = new ResumenService(prisma as never, docentesMock() as never);

    const out = await svc.obtener(
      't1',
      actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: 'tut-1' }),
    );

    expect(out).toEqual({
      alumnos: 1,
      tutores: 2,
      cargosPendientes: 1,
      marcajesHoy: 1,
    });
    expect(prisma.alumno.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', activo: true, id: { in: ['al-hijo'] } },
    });
    expect(prisma.tutor.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', familiaId: 'fam-1' },
    });
    expect(prisma.cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', estado: 'PENDIENTE', alumnoId: { in: ['al-hijo'] } },
    });
    expect(prisma.asistenciaMarcaje.count.mock.calls[0][0].where.alumnoId).toEqual({
      in: ['al-hijo'],
    });
    expect(prisma.asistenciaMarcaje.count.mock.calls[0][0].where.alumnoId.in).not.toContain(
      'al-ajeno',
    );
  });

  it('TUTOR sin tutorId recibe 403', async () => {
    const prisma = prismaMock();
    const svc = new ResumenService(prisma as never, docentesMock() as never);

    await expect(
      svc.obtener('t1', actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: null })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.alumno.count).not.toHaveBeenCalled();
  });

  it('la ventana de marcajes es el día del COLEGIO, no el de UTC', async () => {
    // 4-sep-2026, 19:30 en México. En UTC ya es día 5: la ventana vieja
    // arrancaba a las 00:00Z del 5 y el director veía cero marcajes.
    jest.useFakeTimers().setSystemTime(new Date('2026-09-05T01:30:00.000Z'));
    try {
      const prisma = prismaMock();
      prisma.alumno.count.mockResolvedValue(200);
      prisma.tutor.count.mockResolvedValue(150);
      prisma.cargoPlataforma.count.mockResolvedValue(40);
      prisma.asistenciaMarcaje.count.mockResolvedValue(380);
      const svc = new ResumenService(prisma as never, docentesMock() as never);

      await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }));

      const ventana = prisma.asistenciaMarcaje.count.mock.calls[0][0].where.ocurrioEn;
      expect(ventana.gte.toISOString()).toBe('2026-09-04T06:00:00.000Z');
      expect(ventana.lt.toISOString()).toBe('2026-09-05T06:00:00.000Z');

      // La entrada de las 7:45 de la mañana de hoy sí entra.
      const entrada = new Date('2026-09-04T13:45:00.000Z');
      expect(entrada >= ventana.gte && entrada < ventana.lt).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('TUTOR de otro tenant no ve conteos', async () => {
    const prisma = prismaMock();
    prisma.tutor.findFirst.mockResolvedValue(null);
    const svc = new ResumenService(prisma as never, docentesMock() as never);

    await expect(
      svc.obtener('t1', actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: 'tut-ajeno' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.count).not.toHaveBeenCalled();
  });
});
