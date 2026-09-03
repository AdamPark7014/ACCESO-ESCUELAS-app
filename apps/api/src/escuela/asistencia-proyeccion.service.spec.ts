import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';

describe('AsistenciaProyeccionService', () => {
  function prismaMock(overrides: Record<string, unknown> = {}) {
    return {
      persona: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p1',
          tenantId: 't1',
          nombre: 'Ana',
          tipo: 'ALUMNO',
          alumno: {
            id: 'al1',
            tutores: [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: null } }],
          },
        }),
      },
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'm1',
            ocurrioEn: data.ocurrioEn,
            sentido: data.sentido,
          }),
        ),
      },
      puerta: { findUnique: jest.fn().mockResolvedValue(null) },
      ...overrides,
    };
  }

  it('crea marcaje y avisa cuando persona es ALUMNO con alumno', async () => {
    const prisma = prismaMock();
    const notificaciones = { avisarAcceso: jest.fn().mockResolvedValue(undefined) };
    const svc = new AsistenciaProyeccionService(prisma as never, notificaciones as never);

    const ok = await svc.proyectarEventoCreado({
      id: 'ev1',
      personaId: 'p1',
      puertaId: null,
      ocurrioEn: new Date('2026-09-03T13:00:00.000Z'),
      exitoso: true,
    });

    expect(ok).toBe(true);
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 't1',
          alumnoId: 'al1',
          eventoAccesoId: 'ev1',
          sentido: 'DESCONOCIDO',
        }),
      }),
    );
    expect(notificaciones.avisarAcceso).toHaveBeenCalled();
  });

  it('hereda ENTRADA/SALIDA de la puerta', async () => {
    const prisma = prismaMock({
      puerta: { findUnique: jest.fn().mockResolvedValue({ sentido: 'SALIDA' }) },
    });
    const notificaciones = { avisarAcceso: jest.fn().mockResolvedValue(undefined) };
    const svc = new AsistenciaProyeccionService(prisma as never, notificaciones as never);

    await svc.proyectarEventoCreado({
      id: 'ev1',
      personaId: 'p1',
      puertaId: 'pu1',
      ocurrioEn: new Date(),
      exitoso: true,
    });

    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ sentido: 'SALIDA' }),
      }),
    );
    expect(notificaciones.avisarAcceso).toHaveBeenCalledWith(
      expect.objectContaining({ sentido: 'SALIDA' }),
    );
  });

  it('no crea marcaje si ya existe para el evento', async () => {
    const prisma = prismaMock({
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue({ id: 'm-existente' }),
        create: jest.fn(),
      },
    });
    const notificaciones = { avisarAcceso: jest.fn() };
    const svc = new AsistenciaProyeccionService(prisma as never, notificaciones as never);

    const ok = await svc.proyectarEventoCreado({
      id: 'ev1',
      personaId: 'p1',
      puertaId: null,
      ocurrioEn: new Date(),
      exitoso: true,
    });

    expect(ok).toBe(false);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
    expect(notificaciones.avisarAcceso).not.toHaveBeenCalled();
  });

  it('omite si no es ALUMNO', async () => {
    const prisma = prismaMock({
      persona: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p1',
          tipo: 'STAFF',
          alumno: null,
        }),
      },
      asistenciaMarcaje: { findUnique: jest.fn(), create: jest.fn() },
    });
    const notificaciones = { avisarAcceso: jest.fn() };
    const svc = new AsistenciaProyeccionService(prisma as never, notificaciones as never);

    const ok = await svc.proyectarEventoCreado({
      id: 'ev1',
      personaId: 'p1',
      puertaId: null,
      ocurrioEn: new Date(),
      exitoso: true,
    });

    expect(ok).toBe(false);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('fail-open: marcaje queda aunque avisarAcceso falle', async () => {
    const prisma = prismaMock();
    const notificaciones = {
      avisarAcceso: jest.fn().mockRejectedValue(new Error('canal caído')),
    };
    const svc = new AsistenciaProyeccionService(prisma as never, notificaciones as never);

    await expect(
      svc.proyectarEventoCreado({
        id: 'ev1',
        personaId: 'p1',
        puertaId: null,
        ocurrioEn: new Date(),
        exitoso: true,
      }),
    ).resolves.toBe(true);

    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
  });
});
