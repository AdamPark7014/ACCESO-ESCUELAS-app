import { EventosService, type RelojEventos } from './eventos.service';

function prismaMock() {
  return {
    eventoAcceso: { upsert: jest.fn() },
    persona: { findFirst: jest.fn() },
    puerta: { findFirst: jest.fn() },
  };
}

function hctMock(overrides: {
  configurado?: boolean;
  api?: Record<string, jest.Mock>;
} = {}) {
  return {
    configurado: overrides.configurado ?? true,
    api: {
      suscribirseAMensajes: jest.fn().mockResolvedValue({}),
      obtenerMensajes: jest.fn(),
      completarMensajes: jest.fn().mockResolvedValue({}),
      ...(overrides.api ?? {}),
    },
  };
}

function configMock(modo = 'polling') {
  return {
    get: jest.fn((_k: string, def?: string) =>
      _k === 'HCT_MODO_EVENTOS' ? modo : def,
    ),
  };
}

/** Reloj de prueba: no duerme; encola ticks y deja avanzar a mano. */
function relojFalso(fijo = new Date('2026-08-27T18:00:00.000Z')): RelojEventos & {
  pendientes: Array<() => void>;
  avanzar: () => void;
} {
  const pendientes: Array<() => void> = [];
  return {
    ahora: () => fijo,
    pendientes,
    programar: (fn) => {
      pendientes.push(fn);
      return { cancelar: () => undefined };
    },
    avanzar: () => {
      const fn = pendientes.shift();
      if (fn) fn();
    },
  };
}

describe('EventosService (polling + reloj inyectado)', () => {
  it('modo apagado si HCT no está configurado', () => {
    const svc = new EventosService(
      prismaMock() as never,
      hctMock({ configurado: false }) as never,
      configMock() as never,
    );
    expect(svc.modo).toBe('apagado');
  });

  it('modo push no arranca sondeo ni suscribe', async () => {
    const hct = hctMock();
    const svc = new EventosService(
      prismaMock() as never,
      hct as never,
      configMock('push') as never,
    );
    const reloj = relojFalso();
    svc.reloj = reloj;

    await svc.onModuleInit();

    expect(svc.modo).toBe('push');
    expect(hct.api.suscribirseAMensajes).not.toHaveBeenCalled();
    expect(reloj.pendientes).toHaveLength(0);
  });

  it('polling suscribe y programa el primer tick con el reloj inyectado', async () => {
    const hct = hctMock();
    const svc = new EventosService(
      prismaMock() as never,
      hct as never,
      configMock('polling') as never,
    );
    const reloj = relojFalso();
    svc.reloj = reloj;

    await svc.onModuleInit();

    expect(hct.api.suscribirseAMensajes).toHaveBeenCalled();
    expect(reloj.pendientes).toHaveLength(1);
  });

  it('sondearUnaVez confirma ids aunque el upsert falle', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.eventoAcceso.upsert.mockRejectedValue(new Error('db down'));
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    hct.api.obtenerMensajes.mockResolvedValue({
      list: [{ msgId: 'm1', data: { personName: 'Ana', eventType: 1 } }],
    });

    const svc = new EventosService(prisma as never, hct as never, configMock() as never);
    await svc.sondearUnaVez();

    expect(hct.api.completarMensajes).toHaveBeenCalledWith({ msgIds: ['m1'] });
  });

  it('sondearUnaVez no confirma si la lista viene vacía', async () => {
    const hct = hctMock();
    hct.api.obtenerMensajes.mockResolvedValue({ list: [] });
    const svc = new EventosService(
      prismaMock() as never,
      hct as never,
      configMock() as never,
    );

    await svc.sondearUnaVez();

    expect(hct.api.completarMensajes).not.toHaveBeenCalled();
  });

  it('guardarEvento usa reloj.ahora cuando no hay eventTime', async () => {
    const prisma = prismaMock();
    prisma.eventoAcceso.upsert.mockResolvedValue({});
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    const fijo = new Date('2026-01-15T12:00:00.000Z');
    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
    );
    svc.reloj = relojFalso(fijo);

    const id = await svc.guardarEvento({ msgId: 'e9', data: { doorName: 'Lobby' } });

    expect(id).toBe('e9');
    expect(prisma.eventoAcceso.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ ocurrioEn: fijo, puertaNombre: 'Lobby' }),
      }),
    );
  });

  it('guardarEvento sin msgId ni id devuelve null', async () => {
    const prisma = prismaMock();
    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
    );
    await expect(svc.guardarEvento({ data: {} })).resolves.toBeNull();
    expect(prisma.eventoAcceso.upsert).not.toHaveBeenCalled();
  });
});
