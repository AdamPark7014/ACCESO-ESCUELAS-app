import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';

/**
 * Las horas de estas pruebas van en UTC porque así llegan de la nube, y la
 * jornada está en hora local del plantel (America/Mexico_City, UTC-6). El
 * desfase es el punto: 13:40 UTC son las 07:40 de la mañana en la escuela.
 * Si alguien vuelve a comparar la hora sin convertir, la mitad de estos casos
 * cambia de veredicto.
 */
const T_0740_LOCAL = new Date('2026-09-03T13:40:00.000Z');
const T_0830_LOCAL = new Date('2026-09-03T14:30:00.000Z');
const T_1500_LOCAL = new Date('2026-09-03T21:00:00.000Z');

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
            activo: true,
            nivel: 'PRIMARIA',
            credencialAlterna: false,
            tutores: [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: null } }],
          },
        }),
      },
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'm1',
            ocurrioEn: data.ocurrioEn,
            sentido: data.sentido,
            clasificacion: data.clasificacion,
          }),
        ),
      },
      puerta: { findUnique: jest.fn().mockResolvedValue(null) },
      ...overrides,
    };
  }

  /** La jornada de primaria del colegio sembrado: puntual hasta las 08:00. */
  function jornadaMock(cambios: Record<string, unknown> = {}) {
    return {
      paraNivel: jest.fn().mockResolvedValue({
        nivel: 'PRIMARIA',
        entradaDesde: '07:30',
        entradaHasta: '08:00',
        antiPassbackMin: 0,
        configurada: true,
        actualizadoEn: null,
        ...cambios,
      }),
    };
  }

  function servicio(
    prisma: ReturnType<typeof prismaMock>,
    notificaciones: Record<string, unknown> = { avisarAcceso: jest.fn().mockResolvedValue(undefined) },
    jornada: ReturnType<typeof jornadaMock> = jornadaMock(),
  ) {
    return {
      svc: new AsistenciaProyeccionService(
        prisma as never,
        notificaciones as never,
        jornada as never,
      ),
      notificaciones,
      jornada,
    };
  }

  const evento = (extra: Record<string, unknown> = {}) => ({
    id: 'ev1',
    personaId: 'p1' as string | null,
    puertaId: null as string | null,
    ocurrioEn: T_0740_LOCAL,
    exitoso: true,
    ...extra,
  });

  /** Los datos con los que se llamó a `create`. */
  const creado = (prisma: ReturnType<typeof prismaMock>) =>
    (prisma.asistenciaMarcaje.create as jest.Mock).mock.calls[0][0].data;

  it('crea marcaje y avisa cuando persona es ALUMNO con alumno', async () => {
    const prisma = prismaMock();
    const { svc, notificaciones } = servicio(prisma);

    const ok = await svc.proyectarEventoCreado(evento());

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

  it('el aviso lleva al alumno y retira el «no llegó» pendiente', async () => {
    const n = { avisarAcceso: jest.fn(), descartarNoLlego: jest.fn() };
    const { svc } = servicio(prismaMock(), n);
    await svc.proyectarEventoCreado(evento());
    expect(n.avisarAcceso).toHaveBeenCalledWith(expect.objectContaining({ alumnoId: 'al1' }));
    expect(n.descartarNoLlego).toHaveBeenCalledWith('t1', 'al1', T_0740_LOCAL);
  });

  it('si el lector no lo dejó pasar, a la familia no se le dice que entró', async () => {
    const prisma = prismaMock();
    const n = { avisarAcceso: jest.fn(), descartarNoLlego: jest.fn() };
    const { svc } = servicio(prisma, n);
    await svc.proyectarEventoCreado(evento({ exitoso: false }));
    expect(creado(prisma)).toMatchObject({ exitoso: false });
    expect(n.avisarAcceso).not.toHaveBeenCalled();
    expect(n.descartarNoLlego).not.toHaveBeenCalled();
  });

  it('hereda ENTRADA/SALIDA de la puerta', async () => {
    const prisma = prismaMock({
      puerta: { findUnique: jest.fn().mockResolvedValue({ sentido: 'SALIDA' }) },
    });
    const { svc, notificaciones } = servicio(prisma);

    await svc.proyectarEventoCreado(evento({ puertaId: 'pu1', ocurrioEn: T_1500_LOCAL }));

    expect(creado(prisma)).toMatchObject({ sentido: 'SALIDA', clasificacion: 'SALIDA' });
    expect(notificaciones.avisarAcceso).toHaveBeenCalledWith(
      expect.objectContaining({ sentido: 'SALIDA' }),
    );
  });

  it('no crea marcaje si ya existe para el evento', async () => {
    const prisma = prismaMock({
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue({ id: 'm-existente' }),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    });
    const { svc, notificaciones } = servicio(prisma, { avisarAcceso: jest.fn() });

    const ok = await svc.proyectarEventoCreado(evento());

    expect(ok).toBe(false);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
    expect(notificaciones.avisarAcceso).not.toHaveBeenCalled();
  });

  it('omite si no es ALUMNO', async () => {
    const prisma = prismaMock({
      persona: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', tipo: 'STAFF', alumno: null }),
      },
      asistenciaMarcaje: { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn() },
    });
    const { svc } = servicio(prisma, { avisarAcceso: jest.fn() });

    const ok = await svc.proyectarEventoCreado(evento());

    expect(ok).toBe(false);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('fail-open: marcaje queda aunque avisarAcceso falle', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma, {
      avisarAcceso: jest.fn().mockRejectedValue(new Error('canal caído')),
    });

    await expect(svc.proyectarEventoCreado(evento())).resolves.toBe(true);
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
  });
});

/**
 * El motor de acceso, ya conectado. Antes de esto `evaluarAccesoEscolar` no
 * tenía un solo llamador en producción y el retardo lo calculaba el navegador.
 */
describe('AsistenciaProyeccionService: el veredicto lo emite el motor', () => {
  function armar(opciones: {
    alumno?: Record<string, unknown>;
    puertaSentido?: 'ENTRADA' | 'SALIDA' | null;
    jornada?: Record<string, unknown>;
    ultimoPaso?: Date | null;
  } = {}) {
    const prisma = {
      persona: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p1',
          tenantId: 't1',
          nombre: 'Ana',
          tipo: 'ALUMNO',
          alumno: {
            id: 'al1',
            activo: true,
            nivel: 'PRIMARIA',
            credencialAlterna: false,
            tutores: [],
            ...opciones.alumno,
          },
        }),
      },
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest
          .fn()
          .mockResolvedValue(
            opciones.ultimoPaso ? { ocurrioEn: opciones.ultimoPaso } : null,
          ),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...data, id: 'm1' })),
      },
      puerta: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            opciones.puertaSentido ? { sentido: opciones.puertaSentido } : null,
          ),
      },
    };
    const jornada = {
      paraNivel: jest.fn().mockResolvedValue({
        nivel: 'PRIMARIA',
        entradaDesde: '07:30',
        entradaHasta: '08:00',
        antiPassbackMin: 0,
        configurada: true,
        actualizadoEn: null,
        ...opciones.jornada,
      }),
    };
    const svc = new AsistenciaProyeccionService(
      prisma as never,
      { avisarAcceso: jest.fn().mockResolvedValue(undefined) } as never,
      jornada as never,
    );
    return { svc, prisma };
  }

  const paso = (ocurrioEn: Date, extra: Record<string, unknown> = {}) => ({
    id: 'ev1',
    personaId: 'p1' as string | null,
    puertaId: 'pu1' as string | null,
    ocurrioEn,
    exitoso: true,
    ...extra,
  });

  const veredicto = (prisma: { asistenciaMarcaje: { create: jest.Mock } }) =>
    prisma.asistenciaMarcaje.create.mock.calls[0][0].data.clasificacion;

  it('07:40 locales, con límite a las 08:00, es entrada puntual', async () => {
    const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
    await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
    expect(veredicto(prisma)).toBe('ENTRADA');
  });

  it('08:30 locales es RETARDO, y el marcaje se guarda igual', async () => {
    const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
    await svc.proyectarEventoCreado(paso(T_0830_LOCAL));
    expect(veredicto(prisma)).toBe('RETARDO');
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
  });

  it('la hora se lee en la zona del plantel, no en UTC', async () => {
    // 13:40 UTC son las 07:40 en el colegio. Comparado en UTC saldría RETARDO
    // y el plantel entero llegaría tarde todos los días.
    const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
    await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
    expect(veredicto(prisma)).toBe('ENTRADA');
  });

  it('cada nivel tiene su hora: preescolar entra más tarde', async () => {
    const { svc, prisma } = armar({
      puertaSentido: 'ENTRADA',
      alumno: { nivel: 'PREESCOLAR', credencialAlterna: true },
      jornada: { nivel: 'PREESCOLAR', entradaDesde: '08:15', entradaHasta: '08:45' },
    });
    await svc.proyectarEventoCreado(paso(T_0830_LOCAL));
    expect(veredicto(prisma)).toBe('ENTRADA');
  });

  it('sin jornada configurada no se inventa un retardo', async () => {
    const { svc, prisma } = armar({
      puertaSentido: 'ENTRADA',
      jornada: { entradaDesde: '07:30', entradaHasta: '23:59', configurada: false },
    });
    await svc.proyectarEventoCreado(paso(T_0830_LOCAL));
    expect(veredicto(prisma)).toBe('ENTRADA');
  });

  it('una puerta sin sentido configurado no puede producir un retardo', async () => {
    const { svc, prisma } = armar({ puertaSentido: null });
    await svc.proyectarEventoCreado(paso(T_0830_LOCAL));
    expect(veredicto(prisma)).toBe('ENTRADA');
  });

  it('el alumno dado de baja que entra queda registrado pero no cuenta', async () => {
    const { svc, prisma } = armar({
      puertaSentido: 'ENTRADA',
      alumno: { activo: false },
    });
    await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
    expect(veredicto(prisma)).toBe('NINGUNA');
  });

  it('un intento que el lector marcó fallido no es asistencia', async () => {
    const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
    await svc.proyectarEventoCreado(paso(T_0740_LOCAL, { exitoso: false }));
    expect(veredicto(prisma)).toBe('NINGUNA');
  });

  describe('salir nunca se niega (ADR-0010), tampoco al proyectar', () => {
    it('la salida del alumno dado de baja sigue siendo SALIDA', async () => {
      const { svc, prisma } = armar({
        puertaSentido: 'SALIDA',
        alumno: { activo: false },
      });
      await svc.proyectarEventoCreado(paso(T_1500_LOCAL));
      expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
      expect(veredicto(prisma)).toBe('SALIDA');
    });

    it('la salida no se degrada aunque el lector la marque fallida', async () => {
      // Dar por no salido a quien el lector no alcanzó a validar deja a un
      // menor «dentro» del plantel en el tablero. Ese es el error caro.
      const { svc, prisma } = armar({ puertaSentido: 'SALIDA' });
      await svc.proyectarEventoCreado(paso(T_1500_LOCAL, { exitoso: false }));
      expect(veredicto(prisma)).toBe('SALIDA');
    });

    it('la salida no la toca el anti-passback', async () => {
      const { svc, prisma } = armar({
        puertaSentido: 'SALIDA',
        jornada: { antiPassbackMin: 30 },
        ultimoPaso: new Date(T_1500_LOCAL.getTime() - 60_000),
      });
      await svc.proyectarEventoCreado(paso(T_1500_LOCAL));
      expect(veredicto(prisma)).toBe('SALIDA');
    });
  });

  describe('anti-passback lógico', () => {
    it('apagado (0) ni siquiera consulta el paso anterior', async () => {
      const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
      await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
      expect(prisma.asistenciaMarcaje.findFirst).not.toHaveBeenCalled();
    });

    it('encendido, el segundo paso dentro de la ventana no cuenta dos veces', async () => {
      const { svc, prisma } = armar({
        puertaSentido: 'ENTRADA',
        jornada: { antiPassbackMin: 30 },
        ultimoPaso: new Date(T_0740_LOCAL.getTime() - 2 * 60_000),
      });
      await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
      expect(prisma.asistenciaMarcaje.findFirst).toHaveBeenCalled();
      expect(veredicto(prisma)).toBe('NINGUNA');
    });

    it('encendido, un paso fuera de la ventana sí cuenta', async () => {
      const { svc, prisma } = armar({
        puertaSentido: 'ENTRADA',
        jornada: { antiPassbackMin: 30 },
        ultimoPaso: new Date(T_0740_LOCAL.getTime() - 61 * 60_000),
      });
      await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
      expect(veredicto(prisma)).toBe('ENTRADA');
    });
  });

  it('un P2002 en create (carrera) no tumba el worker: devuelve false', async () => {
    const { Prisma } = require('@prisma/client');
    const { svc, prisma } = armar({ puertaSentido: 'ENTRADA' });
    (prisma.asistenciaMarcaje.create as jest.Mock).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const ok = await svc.proyectarEventoCreado(paso(T_0740_LOCAL));
    expect(ok).toBe(false);
  });
});
