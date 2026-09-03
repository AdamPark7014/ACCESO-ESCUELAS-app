import { ConflictException, NotFoundException } from '@nestjs/common';
import { FamiliasService } from './familias.service';

describe('FamiliasService — alta de tutores', () => {
  function armar() {
    const prisma = {
      familia: { findFirst: jest.fn(), create: jest.fn(), findMany: jest.fn() },
      usuario: { findUnique: jest.fn(), create: jest.fn() },
      tutor: { findUnique: jest.fn(), create: jest.fn(), findFirst: jest.fn() },
      alumno: { findFirst: jest.fn() },
      relacionTutorAlumno: { create: jest.fn() },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
    return { prisma, svc: new FamiliasService(prisma as never) };
  }

  const dto = {
    nombre: 'Ana López',
    email: 'ana@colegio.mx',
    telefono: '5550001111',
    password: 'temporal123',
  };

  it('no crea TUTOR si la familia es de otro tenant', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue(null);

    await expect(svc.crearTutor('t1', 'fam-ajena', dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.familia.findFirst).toHaveBeenCalledWith({
      where: { id: 'fam-ajena', tenantId: 't1' },
    });
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.tutor.create).not.toHaveBeenCalled();
  });

  it('rechaza correo duplicado (Usuario)', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue({ id: 'u-existente', email: 'ana@colegio.mx' });

    await expect(svc.crearTutor('t1', 'fam1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.tutor.create).not.toHaveBeenCalled();
  });

  it('rechaza correo duplicado (Tutor del plantel)', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue({ id: 'tut-existente', email: 'ana@colegio.mx' });

    await expect(svc.crearTutor('t1', 'fam1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('el Usuario TUTOR nace con el tenantId de la ruta, no de otro plantel', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue(null);
    prisma.tutor.create.mockResolvedValue({
      id: 'tut1',
      tenantId: 't1',
      familiaId: 'fam1',
      nombre: dto.nombre,
      email: 'ana@colegio.mx',
    });
    prisma.usuario.create.mockResolvedValue({
      id: 'u1',
      email: 'ana@colegio.mx',
      nombre: dto.nombre,
      rol: 'TUTOR',
      activo: true,
      tenantId: 't1',
      tutorId: 'tut1',
    });

    const r = await svc.crearTutor('t1', 'fam1', dto);

    expect(prisma.usuario.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rol: 'TUTOR',
          tenantId: 't1',
          tutorId: 'tut1',
          email: 'ana@colegio.mx',
        }),
      }),
    );
    expect(r.usuario.tenantId).toBe('t1');
    expect(r.usuario).not.toHaveProperty('passwordHash');
  });
});
