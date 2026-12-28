import { Prisma } from '@prisma/client';
import { EventosService, type RelojEventos } from './eventos.service';
import type { AsistenciaSink } from '../asistencia-sink';

function prismaMock() {
  return {
    eventoAcceso: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'local-1',
        personaId: null,
        puertaId: null,
        ocurrioEn: new Date('2026-01-15T12:00:00.000Z'),
        exitoso: true,
      }),
      upsert: jest.fn(),
    },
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

  it('si la suscripción falla al arrancar, se reintenta sola y empieza a leer', async () => {
    const hct = hctMock();
    hct.api.suscribirseAMensajes.mockRejectedValueOnce(new Error('sin internet'));
    hct.api.obtenerMensajes.mockResolvedValue({ list: [] });
    const svc = new EventosService(prismaMock() as never, hct as never, configMock() as never);
    const reloj = relojFalso();
    svc.reloj = reloj;

    await svc.onModuleInit();
    expect(svc.estado()).toMatchObject({ suscrito: false, fallosSeguidos: 1 });

    reloj.avanzar();
    await new Promise((r) => setImmediate(r));
    expect(hct.api.suscribirseAMensajes).toHaveBeenCalledTimes(2);
    expect(hct.api.obtenerMensajes).toHaveBeenCalledTimes(1);
    expect(svc.estado()).toMatchObject({ suscrito: true, fallosSeguidos: 0 });
  });

  it('tras varios sondeos fallidos vuelve a pedir la suscripción', async () => {
    const hct = hctMock();
    hct.api.obtenerMensajes.mockRejectedValue(new Error('suscripción caducada'));
    const svc = new EventosService(prismaMock() as never, hct as never, configMock() as never);
    const reloj = relojFalso();
    svc.reloj = reloj;
    await svc.onModuleInit();
    for (let i = 0; i < 6; i++) {
      reloj.avanzar();
      await new Promise((r) => setImmediate(r));
    }
    expect(hct.api.suscribirseAMensajes).toHaveBeenCalledTimes(2);
  });

  it('si la base no guarda, no confirma: Hikvision lo reentrega. Lo demás sí se confirma', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.eventoAcceso.create.mockRejectedValueOnce(new Error('base cortada'));
    hct.api.obtenerMensajes.mockResolvedValue({ list: [{ msgId: 'm1' }, { msgId: 'm2' }] });
    const svc = new EventosService(prisma as never, hct as never, configMock() as never);

    await expect(svc.sondearUnaVez()).rejects.toThrow('pendientes de guardar');
    expect(hct.api.completarMensajes).toHaveBeenCalledWith({ msgIds: ['m2'] });
  });

  it('con la base caída insiste siempre, sin soltar el mensaje', async () => {
    const prisma = prismaMock();
    prisma.eventoAcceso.findUnique.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('sin conexión', { code: 'P1001', clientVersion: 'x' }),
    );
    const svc = new EventosService(prisma as never, hctMock() as never, configMock() as never);
    for (let i = 0; i < 30; i++) await expect(svc.guardarEvento({ msgId: 'm1' })).rejects.toThrow();
  });

  it('una hora ilegible no pierde el paso: usa la de llegada', async () => {
    const prisma = prismaMock();
    const svc = new EventosService(prisma as never, hctMock() as never, configMock() as never);
    svc.reloj = relojFalso();
    await svc.guardarEvento({ msgId: 'm1', data: { eventTime: 'ayer' } });
    expect(prisma.eventoAcceso.create.mock.calls[0][0].data.ocurrioEn).toEqual(svc.reloj.ahora());
  });

  it('la puerta se busca en la escuela del alumno, no en otra que la comparte', async () => {
    const prisma = prismaMock();
    prisma.persona.findFirst.mockResolvedValue({ id: 'p1', tenantId: 't2' });
    const svc = new EventosService(prisma as never, hctMock() as never, configMock() as never);
    await svc.guardarEvento({ msgId: 'm1', data: { personId: 'x', doorId: 'd1' } });
    expect(prisma.puerta.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { hctResourceId: 'd1', sitio: { tenantId: 't2' } } }),
    );
  });

  it('un mensaje que nunca se puede guardar se suelta a los 10 intentos', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.eventoAcceso.findUnique.mockResolvedValue(null);
    prisma.eventoAcceso.create.mockRejectedValue(new Error('db down'));
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    hct.api.obtenerMensajes.mockResolvedValue({
      list: [{ msgId: 'm1', data: { personName: 'Ana', eventType: 1 } }],
    });

    const svc = new EventosService(prisma as never, hct as never, configMock() as never);
    for (let i = 0; i < 9; i++) await expect(svc.sondearUnaVez()).rejects.toThrow();
    expect(hct.api.completarMensajes).not.toHaveBeenCalled();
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
    prisma.eventoAcceso.findUnique.mockResolvedValue(null);
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    const fijo = new Date('2026-01-15T12:00:00.000Z');
    prisma.eventoAcceso.create.mockResolvedValue({
      id: 'local-9',
      personaId: null,
      puertaId: null,
      ocurrioEn: fijo,
      exitoso: true,
    });
    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
    );
    svc.reloj = relojFalso(fijo);

    const id = await svc.guardarEvento({ msgId: 'e9', data: { doorName: 'Lobby' } });

    expect(id).toBe('e9');
    expect(prisma.eventoAcceso.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ocurrioEn: fijo, puertaNombre: 'Lobby' }),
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
    expect(prisma.eventoAcceso.create).not.toHaveBeenCalled();
  });

  it('con sink: proyecta solo en create (no en reentrega)', async () => {
    const prisma = prismaMock();
    const sink: AsistenciaSink = {
      proyectarEventoCreado: jest.fn().mockResolvedValue(true),
    };
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    prisma.eventoAcceso.findUnique.mockResolvedValue(null);
    prisma.eventoAcceso.create.mockResolvedValue({
      id: 'ev-local',
      personaId: 'p1',
      puertaId: 'pu1',
      ocurrioEn: new Date('2026-09-03T13:00:00.000Z'),
      exitoso: true,
    });

    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
      sink,
    );

    await svc.guardarEvento({ msgId: 'nuevo', data: { personName: 'Ana' } });
    expect(sink.proyectarEventoCreado).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ev-local', personaId: 'p1', puertaId: 'pu1' }),
    );

    (sink.proyectarEventoCreado as jest.Mock).mockClear();
    prisma.eventoAcceso.findUnique.mockResolvedValue({ id: 'ev-local' });
    await svc.guardarEvento({ msgId: 'nuevo', data: { personName: 'Ana' } });
    expect(prisma.eventoAcceso.create).toHaveBeenCalledTimes(1);
    expect(sink.proyectarEventoCreado).not.toHaveBeenCalled();
  });

  it('sin sink: el evento igual se guarda', async () => {
    const prisma = prismaMock();
    prisma.eventoAcceso.findUnique.mockResolvedValue(null);
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    prisma.eventoAcceso.create.mockResolvedValue({
      id: 'ev-local',
      personaId: null,
      puertaId: null,
      ocurrioEn: new Date(),
      exitoso: true,
    });

    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
      // sin sink
    );

    await expect(
      svc.guardarEvento({ msgId: 'solo-evento', data: {} }),
    ).resolves.toBe('solo-evento');
    expect(prisma.eventoAcceso.create).toHaveBeenCalled();
  });

  it('sink que falla no impide confirmar el msgId', async () => {
    const prisma = prismaMock();
    const sink: AsistenciaSink = {
      proyectarEventoCreado: jest.fn().mockRejectedValue(new Error('proyección rota')),
    };
    prisma.eventoAcceso.findUnique.mockResolvedValue(null);
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.puerta.findFirst.mockResolvedValue(null);
    prisma.eventoAcceso.create.mockResolvedValue({
      id: 'ev-local',
      personaId: 'p1',
      puertaId: null,
      ocurrioEn: new Date(),
      exitoso: true,
    });

    const svc = new EventosService(
      prisma as never,
      hctMock() as never,
      configMock() as never,
      sink,
    );

    await expect(svc.guardarEvento({ msgId: 'm-fail', data: {} })).resolves.toBe('m-fail');
  });
});
