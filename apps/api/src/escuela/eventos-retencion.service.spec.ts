import {
  EventosRetencionService,
  type RelojRetencion,
} from './eventos-retencion.service';

function prismaMock() {
  return {
    asistenciaMarcaje: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    eventoAcceso: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

function configMock(dias: number | string | undefined = 365) {
  return {
    get: jest.fn((_k: string, def?: number) =>
      _k === 'EVENTOS_RETENCION_DIAS' ? dias ?? def : def,
    ),
  };
}

function bitacoraMock() {
  return { registrar: jest.fn().mockResolvedValue(undefined) };
}

function relojFijo(iso: string): RelojRetencion {
  return { ahora: () => new Date(iso) };
}

describe('EventosRetencionService', () => {
  it('con EVENTOS_RETENCION_DIAS=0 no borra ni registra', async () => {
    const prisma = prismaMock();
    const bitacora = bitacoraMock();
    const svc = new EventosRetencionService(
      prisma as never,
      configMock(0) as never,
      bitacora as never,
    );
    svc.reloj = relojFijo('2026-09-03T12:00:00.000Z');

    await expect(svc.purgar()).resolves.toBeNull();
    expect(prisma.asistenciaMarcaje.deleteMany).not.toHaveBeenCalled();
    expect(prisma.eventoAcceso.deleteMany).not.toHaveBeenCalled();
    expect(bitacora.registrar).not.toHaveBeenCalled();
  });

  it('calcula el corte con el reloj inyectado y borra sin PII', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.deleteMany.mockResolvedValue({ count: 3 });
    prisma.eventoAcceso.deleteMany.mockResolvedValue({ count: 7 });
    const bitacora = bitacoraMock();
    const svc = new EventosRetencionService(
      prisma as never,
      configMock(365) as never,
      bitacora as never,
    );
    // Ahora = 2026-09-03 → corte = 2025-09-03
    svc.reloj = relojFijo('2026-09-03T04:00:00.000Z');

    const res = await svc.purgar();

    const corteEsperado = new Date('2025-09-03T04:00:00.000Z').toISOString();
    expect(res).toEqual({
      eventosBorrados: 7,
      asistenciasBorradas: 3,
      corteEn: corteEsperado,
    });

    expect(prisma.asistenciaMarcaje.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { ocurrioEn: { lt: new Date(corteEsperado) } },
          { evento: { ocurrioEn: { lt: new Date(corteEsperado) } } },
        ],
      },
    });
    expect(prisma.eventoAcceso.deleteMany).toHaveBeenCalledWith({
      where: { ocurrioEn: { lt: new Date(corteEsperado) } },
    });

    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'eventos.purga',
        metodo: 'CRON',
        detalle: {
          eventosBorrados: 7,
          asistenciasBorradas: 3,
          retencionDias: 365,
          corteEn: corteEsperado,
        },
      }),
    );
    const detalle = bitacora.registrar.mock.calls[0][0].detalle as Record<
      string,
      unknown
    >;
    expect(detalle).not.toHaveProperty('personaNombre');
    expect(detalle).not.toHaveProperty('alumnoId');
    expect(detalle).not.toHaveProperty('personaId');
  });

  it('si no hay nada que borrar no escribe en bitácora', async () => {
    const prisma = prismaMock();
    const bitacora = bitacoraMock();
    const svc = new EventosRetencionService(
      prisma as never,
      configMock(30) as never,
      bitacora as never,
    );
    svc.reloj = relojFijo('2026-09-03T04:00:00.000Z');

    const res = await svc.purgar();
    expect(res?.eventosBorrados).toBe(0);
    expect(res?.asistenciasBorradas).toBe(0);
    expect(bitacora.registrar).not.toHaveBeenCalled();
  });
});
