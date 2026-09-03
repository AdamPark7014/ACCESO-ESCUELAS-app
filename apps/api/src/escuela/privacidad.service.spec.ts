import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PrivacidadService } from './privacidad.service';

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

function prismaBase() {
  return {
    solicitudArco: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    relacionTutorAlumno: { findFirst: jest.fn() },
    alumno: { findFirst: jest.fn() },
    consentimiento: { count: jest.fn() },
    asistenciaMarcaje: { count: jest.fn() },
    cargoPlataforma: { count: jest.fn() },
    nivelAccesoAsignacion: { count: jest.fn() },
    constanciaCancelacion: { create: jest.fn() },
    persona: { delete: jest.fn() },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        constanciaCancelacion: { create: jest.fn() },
        alumno: { delete: jest.fn() },
        persona: { delete: jest.fn() },
        solicitudArco: { update: jest.fn() },
      }),
    ),
  };
}

describe('PrivacidadService', () => {
  it('TUTOR presenta ARCO solo por hijo vinculado', async () => {
    const prisma = prismaBase();
    prisma.relacionTutorAlumno.findFirst.mockResolvedValue({ tutorId: 'tut-1', alumnoId: 'al-1' });
    prisma.solicitudArco.create.mockResolvedValue({
      id: 's1',
      tipo: 'ACCESO',
      estado: 'RECIBIDA',
      recibidaEn: new Date('2026-09-01T12:00:00Z'),
    });
    const hct = { api: { borrarPersona: jest.fn() } };
    const svc = new PrivacidadService(prisma as never, hct as never);

    const out = await svc.presentar('t1', actor({ id: 'u1', rol: 'TUTOR', tutorId: 'tut-1' }), {
      alumnoId: 'al-1',
      tipo: 'ACCESO',
    });

    expect(out.estado).toBe('RECIBIDA');
    expect(out.reloj).toBeDefined();
    expect(prisma.solicitudArco.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tutorId: 'tut-1',
          alumnoId: 'al-1',
          tipo: 'ACCESO',
          estado: 'RECIBIDA',
        }),
      }),
    );
  });

  it('TUTOR no presenta por alumno ajeno', async () => {
    const prisma = prismaBase();
    prisma.relacionTutorAlumno.findFirst.mockResolvedValue(null);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    await expect(
      svc.presentar('t1', actor({ id: 'u1', rol: 'TUTOR', tutorId: 'tut-1' }), {
        alumnoId: 'al-x',
        tipo: 'ACCESO',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('tramite / resolver / ejecutar ACCESO (staff)', async () => {
    const prisma = prismaBase();
    const admin = actor({ id: 'admin', rol: 'ADMIN' });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'RECIBIDA',
      respondidaEn: null,
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'EN_TRAMITE' });

    await expect(svc.marcarEnTramite('t1', admin, 's1')).resolves.toEqual(
      expect.objectContaining({ estado: 'EN_TRAMITE' }),
    );

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'EN_TRAMITE',
      respondidaEn: null,
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'CONCEDIDA' });
    await expect(
      svc.resolver('t1', admin, 's1', { concedida: true }),
    ).resolves.toEqual(expect.objectContaining({ estado: 'CONCEDIDA' }));

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'CONCEDIDA',
      respondidaEn: new Date(),
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'EJECUTADA' });
    await expect(svc.ejecutar('t1', admin, 's1')).resolves.toEqual(
      expect.objectContaining({ estado: 'EJECUTADA' }),
    );
  });

  it('TUTOR no puede resolver', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      estado: 'RECIBIDA',
      respondidaEn: null,
    });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.resolver('t1', actor({ id: 'u', rol: 'TUTOR', tutorId: 't' }), 's1', {
        concedida: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('ejecutar CANCELACION borra local y tolera fallo HCT', async () => {
    const prisma = prismaBase();
    const admin = actor({ id: 'admin', rol: 'DIRECTOR' });
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's-c',
      tenantId: 't1',
      tipo: 'CANCELACION',
      estado: 'CONCEDIDA',
      ejecutadaEn: null,
      alumnoId: 'al-1',
      respondidaEn: new Date(),
      prorrogaUsada: false,
      recibidaEn: new Date(),
    });
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'al-1',
      personaId: 'per-1',
      persona: { hctPersonId: 'hct-1' },
    });
    prisma.consentimiento.count.mockResolvedValue(1);
    prisma.asistenciaMarcaje.count.mockResolvedValue(2);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.nivelAccesoAsignacion.count.mockResolvedValue(0);

    const borrarPersona = jest.fn().mockRejectedValue(new Error('HCT caído'));
    const svc = new PrivacidadService(prisma as never, { api: { borrarPersona } } as never);

    const out = await svc.ejecutarCancelacion('t1', admin, 's-c');

    expect(borrarPersona).toHaveBeenCalledWith('hct-1');
    expect(out.estado).toBe('EJECUTADA');
    expect(out.hctBorrado).toBe(false);
    expect(out.hctError).toMatch(/HCT caído/);
    expect(out.inventario.photoData).toBe(0);
    expect(out.huellaSha256).toHaveLength(64);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('cargar inexistente → NotFound', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue(null);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.marcarEnTramite('t1', actor({ id: 'a', rol: 'ADMIN' }), 'nope'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('prorroga doble falla', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      estado: 'EN_TRAMITE',
      respondidaEn: null,
      prorrogaUsada: true,
      recibidaEn: new Date(),
    });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.prorrogar('t1', actor({ id: 'a', rol: 'ADMIN' }), 's1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
