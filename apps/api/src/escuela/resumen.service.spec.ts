import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { ResumenService } from './resumen.service';

function prismaMock() {
  return {
    tutor: { findFirst: jest.fn(), count: jest.fn() },
    relacionTutorAlumno: { findMany: jest.fn() },
    alumno: { count: jest.fn() },
    cargoPlataforma: { count: jest.fn() },
    asistenciaMarcaje: { count: jest.fn() },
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
  it('ADMIN cuenta todo el tenant, sin filtrar por familia', async () => {
    const prisma = prismaMock();
    prisma.alumno.count.mockResolvedValue(12);
    prisma.tutor.count.mockResolvedValue(8);
    prisma.cargoPlataforma.count.mockResolvedValue(3);
    prisma.asistenciaMarcaje.count.mockResolvedValue(5);
    const svc = new ResumenService(prisma as never);

    const out = await svc.obtener('t1', actor({ id: 'u1', rol: 'ADMIN' }));

    expect(out).toEqual({
      alumnos: 12,
      tutores: 8,
      cargosPendientes: 3,
      marcajesHoy: 5,
    });
    expect(prisma.alumno.count).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
    expect(prisma.tutor.count).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
    });
    expect(prisma.cargoPlataforma.count).toHaveBeenCalledWith({
      where: { tenantId: 't1', estado: 'PENDIENTE' },
    });
    expect(prisma.relacionTutorAlumno.findMany).not.toHaveBeenCalled();
  });

  it('TUTOR solo cuenta hijos, tutores de su familia, cargos y marcajes de esos alumnos', async () => {
    const prisma = prismaMock();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut-1', familiaId: 'fam-1', tenantId: 't1' });
    prisma.relacionTutorAlumno.findMany.mockResolvedValue([{ alumnoId: 'al-hijo' }]);
    prisma.alumno.count.mockResolvedValue(1);
    prisma.tutor.count.mockResolvedValue(2);
    prisma.cargoPlataforma.count.mockResolvedValue(1);
    prisma.asistenciaMarcaje.count.mockResolvedValue(1);
    const svc = new ResumenService(prisma as never);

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
      where: { tenantId: 't1', id: { in: ['al-hijo'] } },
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
    const svc = new ResumenService(prisma as never);

    await expect(
      svc.obtener('t1', actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: null })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.alumno.count).not.toHaveBeenCalled();
  });

  it('TUTOR de otro tenant no ve conteos', async () => {
    const prisma = prismaMock();
    prisma.tutor.findFirst.mockResolvedValue(null);
    const svc = new ResumenService(prisma as never);

    await expect(
      svc.obtener('t1', actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: 'tut-ajeno' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.count).not.toHaveBeenCalled();
  });
});
