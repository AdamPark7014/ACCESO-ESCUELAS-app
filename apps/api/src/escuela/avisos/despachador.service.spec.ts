import type { ResultadoEnvio } from '../mensajeria/puerto';
import { DespachadorAvisosService } from './despachador.service';

const AHORA = new Date('2026-09-07T15:00:00.000Z');

type Fila = {
  id: string;
  tenantId: string;
  tutorId: string | null;
  alumnoDestinoId?: string | null;
  tipo: string;
  canal: string;
  titulo: string;
  cuerpo: string;
  creadoEn: Date;
  intentos: number;
  estado: string;
  enviadaEn: Date | null;
  proximoIntentoEn: Date | null;
  error: string | null;
  alumnoId: string | null;
  claveUnica?: string | null;
  pushEn?: Date | null;
};

function fila(parcial: Partial<Fila> = {}): Fila {
  return {
    id: 'a1',
    tenantId: 't1',
    tutorId: 'tu1',
    tipo: 'INASISTENCIA',
    canal: 'INAPP',
    titulo: 'No registró entrada',
    cuerpo: 'Ana no registró entrada al plantel hoy.',
    creadoEn: AHORA,
    intentos: 0,
    estado: 'PENDIENTE',
    enviadaEn: null,
    proximoIntentoEn: AHORA,
    error: null,
    alumnoId: 'al1',
    ...parcial,
  };
}

type OpcionesEntorno = {
  filas?: Fila[];
  preferencias?: { tutorId: string; tipo: string; canales: string[] }[];
  tutor?: { id: string; nombre: string; email: string; telefono: string | null };
  candadoLibre?: boolean;
  whatsappUsadosHoy?: number;
  config?: Record<string, string>;
  whatsapp?: ResultadoEnvio | (() => ResultadoEnvio);
  correo?: ResultadoEnvio;
  sms?: ResultadoEnvio;
  telefonos?: string[];
  push?: ResultadoEnvio;
};

function entorno(op: OpcionesEntorno = {}) {
  const filas = op.filas ?? [fila()];
  const tutor = op.tutor ?? {
    id: 'tu1',
    nombre: 'Adriana Sánchez',
    email: 'adriana@ejemplo.mx',
    telefono: '5215550000000',
  };

  const prisma = {
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(prisma),
    $queryRawUnsafe: jest.fn(async () => [{ ok: op.candadoLibre ?? true }]),
    notificacion: {
      findMany: jest.fn(async ({ where, take }: { where: any; take?: number }) => {
        // La consulta de «a quién se le dijo hoy que no llegó».
        if (where.estado === 'ENVIADO') {
          return filas.filter((f) => f.tipo === where.tipo && f.estado === 'ENVIADO' && f.canal !== 'INAPP');
        }
        return filas
          .filter(
            (f) =>
              (where.tipo.in ? where.tipo.in.includes(f.tipo) : !where.tipo.notIn.includes(f.tipo)) &&
              f.estado === 'PENDIENTE' &&
              f.enviadaEn === null &&
              (f.proximoIntentoEn === null || f.proximoIntentoEn.getTime() <= AHORA.getTime()),
          )
          .sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime())
          .slice(0, take)
          // Copias, como devuelve Prisma: si se entregaran las referencias, el
          // reclamo se leería a sí mismo y el contador saldría al doble.
          .map((f) => ({ ...f }));
      }),
      updateMany: jest.fn(
        async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
          const f = filas.find(
            (x) =>
              x.id === where.id &&
              (where.estado === undefined || x.estado === where.estado) &&
              (where.intentos === undefined || x.intentos === where.intentos),
          );
          if (!f) return { count: 0 };
          Object.assign(f, data);
          return { count: 1 };
        },
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string; estado?: string } }) => {
        const f = filas.find((x) => x.id === where.id && (where.estado === undefined || x.estado === where.estado));
        return f ? { id: f.id } : null;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<Fila> }) => {
        const f = filas.find((x) => x.id === where.id);
        if (f) Object.assign(f, data);
        return f;
      }),
      count: jest.fn(async () => op.whatsappUsadosHoy ?? 0),
    },
    tutor: { findMany: jest.fn(async () => [tutor]) },
    preferenciaDeAviso: { findMany: jest.fn(async () => op.preferencias ?? []) },
    tenant: {
      findMany: jest.fn(async () => [
        { id: 't1', nombre: 'Colegio Demo', marcaNombreCorto: 'Demo' },
      ]),
    },
    alumno: {
      findMany: jest.fn(async () => [{ id: 'al1', persona: { nombre: 'Ana Ruiz' } }]),
    },
  };

  const respuesta = (r?: ResultadoEnvio | (() => ResultadoEnvio)) =>
    jest.fn(
      async (
        _dest: Record<string, unknown>,
        _msg: Record<string, unknown>,
      ): Promise<ResultadoEnvio> => (typeof r === 'function' ? r() : (r ?? { ok: true })),
    );

  const whatsapp = { enviar: respuesta(op.whatsapp) };
  const correo = { enviar: respuesta(op.correo) };
  const sms = { enviar: respuesta(op.sms) };
  const push = { enviar: respuesta(op.push) };
  const dispositivos = {
    deTutores: jest.fn(async () => new Map([['tu1', (op.telefonos ?? []).map((id) => ({ id, token: id, plataforma: 'ANDROID' }))]])),
    retirarMuertos: jest.fn(async (_ids: readonly string[]) => undefined),
    anotarUso: jest.fn(async (_ids: string[], _cuando: Date) => undefined),
  };
  const bitacora = {
    registrar: jest.fn(async (_entrada: Record<string, unknown>) => undefined),
  };
  const config = {
    get: (k: string, def?: unknown) => op.config?.[k] ?? def,
  };

  const svc = new DespachadorAvisosService(
    prisma as never,
    config as never,
    whatsapp as never,
    correo as never,
    sms as never,
    bitacora as never,
    push as never,
    dispositivos as never,
  );
  svc.reloj = { ahora: () => AHORA };

  return { svc, prisma, filas, whatsapp, correo, sms, bitacora, push, dispositivos };
}

describe('DespachadorAvisosService — un solo despachador a la vez', () => {
  it('si otra instancia tiene el candado de Postgres, esta pasada no toca nada', async () => {
    const { svc, whatsapp, filas } = entorno({ candadoLibre: false });
    const r = await svc.despachar();
    expect(r.omitido).toBe('otro-despachador');
    expect(r.reclamados).toBe(0);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe('PENDIENTE');
  });

  it('el reclamo es compara-y-cambia: si otro tocó la fila, se deja en paz', async () => {
    const { svc, prisma, whatsapp } = entorno();
    // Alguien incrementó `intentos` entre el SELECT y el UPDATE.
    prisma.notificacion.updateMany = jest.fn(async () => ({ count: 0 })) as never;

    const r = await svc.despachar();
    expect(r.reclamados).toBe(0);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
  });

  it('al reclamar arrienda la fila: deja de ser candidata mientras se entrega', async () => {
    const { svc, filas } = entorno({ config: { AVISOS_ARRENDAMIENTO_MIN: '5' } });
    await svc.despachar();
    // Se entregó, así que el estado final es ENVIADO; lo que importa es que el
    // reclamo escribió el arrendamiento antes de intentar el envío.
    expect(filas[0].intentos).toBe(1);
    expect(filas[0].estado).toBe('ENVIADO');
  });

  it('AVISOS_DESPACHO_ACTIVO=0 apaga el cron de esta réplica...', async () => {
    const { svc, prisma } = entorno({ config: { AVISOS_DESPACHO_ACTIVO: '0' } });
    const r = await svc.pasada();
    expect(r.omitido).toBe('apagado');
    expect(prisma.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  it('...pero la dirección sí puede forzar una pasada a mano', async () => {
    const { svc, filas } = entorno({ config: { AVISOS_DESPACHO_ACTIVO: '0' } });
    const r = await svc.despachar();
    expect(r).toMatchObject({ reclamados: 1, enviados: 1 });
    expect(filas[0].estado).toBe('ENVIADO');
  });
});

describe('DespachadorAvisosService — entrega', () => {
  it('a quien eligió solo el portal no se le manda nada fuera', async () => {
    const { svc, filas, whatsapp, correo } = entorno({
      preferencias: [{ tutorId: 'tu1', tipo: 'ENTRADA', canales: ['INAPP'] }],
      filas: [fila({ tipo: 'ENTRADA', titulo: 'Entrada', cuerpo: 'Ana entró a las 07:45.' })],
    });

    const r = await svc.despachar();
    expect(r).toMatchObject({ reclamados: 1, enviados: 1, soloPortal: 1 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'INAPP', enviadaEn: AHORA });
  });

  it('la inasistencia sí sale por WhatsApp, con nombre de plantel y de alumno', async () => {
    const { svc, filas, whatsapp } = entorno();
    const r = await svc.despachar();

    expect(r).toMatchObject({ enviados: 1, soloPortal: 0 });
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    const [destino, mensaje] = whatsapp.enviar.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(destino).toMatchObject({
      tutorId: 'tu1',
      telefono: '5215550000000',
      correo: 'adriana@ejemplo.mx',
    });
    expect(mensaje).toMatchObject({ tipo: 'INASISTENCIA', alumno: 'Ana Ruiz', plantel: 'Demo' });
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'WHATSAPP' });
  });

  it('si WhatsApp no está contratado, el aviso baja al correo solo', async () => {
    const { svc, filas, whatsapp, correo } = entorno({
      whatsapp: { ok: true, skipped: true },
    });
    await svc.despachar();
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO' });
  });

  it('el aviso viaja saneado: el cuerpo con CURP no llega al adaptador', async () => {
    const { svc, whatsapp } = entorno({
      filas: [fila({ cuerpo: 'Ana CURP GOPA850101HDFRRN09 no llegó' })],
    });
    await svc.despachar();
    const mensaje = whatsapp.enviar.mock.calls[0][1] as { cuerpo: string };
    expect(mensaje.cuerpo).not.toContain('GOPA850101HDFRRN09');
    expect(mensaje.cuerpo).toContain('[redactado]');
  });
});

describe('DespachadorAvisosService — reintento y tope', () => {
  it('un fallo temporal reprograma con espera creciente y acaba en FALLIDO', async () => {
    const { svc, filas } = entorno({
      whatsapp: { ok: false, error: 'WhatsApp HTTP 503: upstream' },
    });

    // Intento 1: reprograma a +1 min.
    let r = await svc.despachar();
    expect(r).toMatchObject({ reclamados: 1, reprogramados: 1, fallidos: 0 });
    expect(filas[0]).toMatchObject({ estado: 'PENDIENTE', intentos: 1 });
    expect(filas[0].proximoIntentoEn).toEqual(new Date(AHORA.getTime() + 60_000));
    expect(filas[0].error).toContain('503');

    // El despachador no lo vuelve a tomar hasta que venza la espera.
    r = await svc.despachar();
    expect(r.reclamados).toBe(0);

    // Se simula el paso del tiempo devolviéndolo a la ventana.
    for (let i = 2; i <= 4; i++) {
      filas[0].proximoIntentoEn = AHORA;
      r = await svc.despachar();
      expect(filas[0].intentos).toBe(i);
      expect(filas[0].estado).toBe('PENDIENTE');
    }

    // Quinto intento: se agota el tope y deja de insistir.
    filas[0].proximoIntentoEn = AHORA;
    r = await svc.despachar();
    expect(r).toMatchObject({ fallidos: 1 });
    expect(filas[0]).toMatchObject({ estado: 'FALLIDO', intentos: 5, proximoIntentoEn: null });
    expect(filas[0].error).toContain('agotados 5 intentos');
  });

  it('un aviso que se descartó mientras iba en camino no vuelve a la cola (aprobar un justificante)', async () => {
    const filas = [fila()];
    const { svc } = entorno({
      filas,
      // Mientras el envío falla de forma transitoria, prefectura aprueba el justificante y descarta el aviso.
      whatsapp: () => {
        filas[0].estado = 'DESCARTADO';
        return { ok: false, error: 'WhatsApp HTTP 503: upstream' };
      },
    });
    const r = await svc.despachar();
    expect(filas[0].estado).toBe('DESCARTADO');
    expect(r.reprogramados).toBe(0);
  });

  it('un aviso que se descartó DESPUES de reclamarlo y ANTES de entregarlo no sale', async () => {
    const { svc, prisma, filas, whatsapp, correo } = entorno();
    // Entre el reclamo y la entrega (se cargan tutores y preferencias) prefectura aprueba el justificante.
    prisma.tutor.findMany.mockImplementationOnce(async () => {
      filas[0].estado = 'DESCARTADO';
      return [{ id: 'tu1', nombre: 'Adriana', email: 'adriana@ejemplo.mx', telefono: '5215550000000' }];
    });
    const r = await svc.despachar();
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe('DESCARTADO');
    expect(r.enviados).toBe(0);
  });

  it('si el envio ya salio y el aviso ya no esta pendiente, el desenlace no lo vuelve a ENVIADO ni a FALLIDO por encima del descarte', async () => {
    const filas2 = [fila()];
    const { svc } = entorno({
      filas: filas2,
      whatsapp: () => {
        filas2[0].estado = 'DESCARTADO';
        return { ok: false, error: 'WhatsApp HTTP 400: permanente' };
      },
    });
    await svc.despachar();
    expect(filas2[0].estado).toBe('DESCARTADO');
  });

  it('si el aviso SALIO justo cuando lo descartaban, queda ENVIADO y se cuenta como enviado (la bitacora no miente)', async () => {
    const filas3 = [fila()];
    const { svc, whatsapp } = entorno({
      filas: filas3,
      // El mensaje ya va en camino cuando prefectura aprueba el justificante y descarta la fila.
      whatsapp: () => {
        filas3[0].estado = 'DESCARTADO';
        return { ok: true };
      },
    });
    const r = await svc.despachar();
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    expect(filas3[0].estado).toBe('ENVIADO');
    expect(filas3[0].enviadaEn).toBeTruthy();
    expect(r).toMatchObject({ enviados: 1, descartados: 0 });
  });

  it('un fallo permanente no gasta cinco intentos: FALLIDO al primero', async () => {
    const { svc, filas } = entorno({
      filas: [fila({ tipo: 'BOLETA' })],
      preferencias: [{ tutorId: 'tu1', tipo: 'BOLETA', canales: ['CORREO'] }],
      correo: {
        ok: false,
        permanente: true,
        error: 'El remitente usa un dominio que no controlamos',
      },
    });

    const r = await svc.despachar();
    expect(r).toMatchObject({ fallidos: 1, reprogramados: 0 });
    expect(filas[0]).toMatchObject({ estado: 'FALLIDO', intentos: 1, canal: 'CORREO' });
    expect(filas[0].error).toContain('no controlamos');
  });

  it('rebasado el tope diario de WhatsApp, el aviso se va por correo', async () => {
    const { svc, filas, whatsapp, correo } = entorno({
      whatsappUsadosHoy: 200,
      config: { WHATSAPP_TOPE_DIARIO: '200' },
    });

    await svc.despachar();
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO' });
  });

  it('el tope cuenta también lo que se manda dentro de la misma pasada', async () => {
    const { svc, filas, whatsapp, correo } = entorno({
      filas: [fila({ id: 'a1' }), fila({ id: 'a2' })],
      whatsappUsadosHoy: 0,
      config: { WHATSAPP_TOPE_DIARIO: '1' },
    });

    await svc.despachar();
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(filas.map((f) => f.canal)).toEqual(['WHATSAPP', 'CORREO']);
  });
});

describe('DespachadorAvisosService — la hora de entrada', () => {
  const muchos = (n: number, parcial: Partial<Fila> = {}) =>
    Array.from({ length: n }, (_, i) => fila({ id: `${parcial.tipo ?? 'x'}${i}`, ...parcial }));

  it('una pasada vacía la cola aunque pase de un lote: 200 entradas no esperan 8 minutos', async () => {
    const { svc, filas } = entorno({ filas: muchos(200, { tipo: 'ENTRADA' }) });
    const r = await svc.pasada();
    expect(r).toMatchObject({ reclamados: 200, enviados: 200 });
    expect(filas.every((f) => f.estado === 'ENVIADO')).toBe(true);
  });

  it('dos pasadas a la vez en el mismo proceso no se enciman', async () => {
    const { svc } = entorno({ filas: muchos(30, { tipo: 'ENTRADA' }) });
    const [a, b] = await Promise.all([svc.pasada(), svc.pasada()]);
    expect(a.reclamados).toBe(30);
    expect(b).toMatchObject({ reclamados: 0, omitido: 'otro-despachador' });
  });

  it('las entradas van antes que los cobros encolados primero', async () => {
    const { svc, filas } = entorno({
      filas: [
        ...muchos(30, { tipo: 'COBRO', creadoEn: new Date(AHORA.getTime() - 60_000) }),
        ...muchos(10, { tipo: 'ENTRADA' }),
      ],
    });
    await svc.despachar({ lote: 25 });
    expect(filas.filter((f) => f.tipo === 'ENTRADA').every((f) => f.estado === 'ENVIADO')).toBe(true);
    expect(filas.filter((f) => f.tipo === 'COBRO' && f.estado === 'ENVIADO')).toHaveLength(15);
  });

  it('el tope de WhatsApp aguanta varios envíos a la vez', async () => {
    const { svc, whatsapp } = entorno({
      filas: muchos(20, { tipo: 'INASISTENCIA' }),
      config: { WHATSAPP_TOPE_DIARIO: '3' },
    });
    await svc.despachar();
    expect(whatsapp.enviar).toHaveBeenCalledTimes(3);
  });

  it('a quien se le dijo «no llegó» por WhatsApp se le avisa por WhatsApp que ya llegó', async () => {
    const { svc, whatsapp, filas } = entorno({
      filas: [
        fila({ id: 'falta', estado: 'ENVIADO', canal: 'WHATSAPP', enviadaEn: AHORA }),
        fila({ id: 'llego', tipo: 'ENTRADA' }),
        fila({ id: 'otro', tipo: 'ENTRADA', alumnoId: 'al2' }),
      ],
    });
    await svc.despachar();
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    expect(filas[1]).toMatchObject({ estado: 'ENVIADO', canal: 'WHATSAPP' });
    expect(filas[2]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO' });
  });

  it('«recibimos tu pago» no usa la plantilla de WhatsApp que dice «cargo pendiente»', async () => {
    const { svc, whatsapp, filas } = entorno({
      filas: [fila({ tipo: 'COBRO', claveUnica: 'pago:pg1' })],
      preferencias: [{ tutorId: 'tu1', tipo: 'COBRO', canales: ['WHATSAPP'] }],
    });
    await svc.despachar();
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'INAPP' });
  });
});

describe('DespachadorAvisosService — lo que NO se manda', () => {
  it('preferencia vacía = baja voluntaria: se descarta y se deja escrito', async () => {
    const { svc, filas, whatsapp, correo } = entorno({
      preferencias: [{ tutorId: 'tu1', tipo: 'INASISTENCIA', canales: [] }],
    });

    const r = await svc.despachar();
    expect(r).toMatchObject({ descartados: 1, enviados: 0 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe('DESCARTADO');
    expect(filas[0].error).toContain('desactivó');
  });

  it('un aviso caducado no se entrega tarde: se descarta con el motivo', async () => {
    const { svc, filas, whatsapp } = entorno({
      // La inasistencia vive 4 horas; esta se creó hace 5.
      filas: [fila({ creadoEn: new Date(AHORA.getTime() - 5 * 60 * 60_000) })],
    });

    const r = await svc.despachar();
    expect(r).toMatchObject({ descartados: 1 });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe('DESCARTADO');
    expect(filas[0].error).toContain('Caducó');
  });

  it('las filas ya entregadas antes de la migración NO se vuelven a mandar', async () => {
    // El caso real: la columna `estado` nació con PENDIENTE por omisión, así
    // que los avisos viejos quedaron PENDIENTE con `enviadaEn` puesto.
    const { svc, filas, whatsapp } = entorno({
      filas: [
        fila({
          id: 'vieja',
          estado: 'PENDIENTE',
          enviadaEn: new Date('2026-09-02T17:59:02.915Z'),
          creadoEn: new Date('2026-09-02T17:59:02.915Z'),
          proximoIntentoEn: null,
        }),
      ],
    });

    const r = await svc.despachar();
    expect(r.reclamados).toBe(0);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe('PENDIENTE');
  });

  it('sin teléfono ni correo no hay por dónde: se descarta explicando', async () => {
    const { svc, filas } = entorno({
      tutor: { id: 'tu1', nombre: 'Sin datos', email: '', telefono: null },
      preferencias: [{ tutorId: 'tu1', tipo: 'INASISTENCIA', canales: ['WHATSAPP', 'CORREO'] }],
    });

    const r = await svc.despachar();
    expect(r).toMatchObject({ descartados: 1 });
    expect(filas[0].error).toContain('Sin canal utilizable');
  });

  it('deja el resumen en bitácora sin cuerpos ni destinatarios', async () => {
    const { svc, bitacora } = entorno();
    await svc.despachar();
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'avisos.despacho',
        metodo: 'CRON',
        detalle: expect.objectContaining({ reclamados: 1, enviados: 1 }),
      }),
    );
    const detalle = JSON.stringify(bitacora.registrar.mock.calls[0][0]);
    expect(detalle).not.toContain('tu1');
    expect(detalle).not.toContain('Ana');
  });
});

describe('DespachadorAvisosService — avisos para la cuenta de un alumno (A-01)', () => {
  const deAlumno = (parcial: Partial<Fila> = {}) =>
    fila({
      id: 'av1',
      tutorId: null,
      alumnoDestinoId: 'al1',
      tipo: 'CALIFICACION',
      titulo: 'Calificación nueva en Matemáticas',
      cuerpo: 'Ya tienes calificación en «Fracciones». Ábrela para verla.',
      ...parcial,
    });

  it('un aviso del alumno es solo portal: ENVIADO, sin tutor, sin preferencias y sin ningún canal externo', async () => {
    const { svc, filas, whatsapp, correo, sms, prisma } = entorno({ filas: [deAlumno()] });

    const r = await svc.despachar();

    expect(r).toMatchObject({ reclamados: 1, enviados: 1, soloPortal: 1, descartados: 0, fallidos: 0 });
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'INAPP', enviadaEn: AHORA, error: null });
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(sms.enviar).not.toHaveBeenCalled();
    // No hay tutor que buscar: la consulta de tutores recibe una lista vacía, no `[null]`.
    expect(prisma.tutor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: [] } } }),
    );
  });

  it('no se mezcla con los de la familia en el mismo lote: cada uno sale por lo suyo', async () => {
    const { svc, filas, whatsapp } = entorno({
      filas: [deAlumno(), fila({ id: 'av2', creadoEn: new Date(AHORA.getTime() + 1) })],
    });

    const r = await svc.despachar();

    expect(r).toMatchObject({ reclamados: 2, enviados: 2, soloPortal: 1 });
    expect(filas.map((f) => f.estado)).toEqual(['ENVIADO', 'ENVIADO']);
    // La inasistencia de la familia sí salió por WhatsApp; la del alumno, no.
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
  });
});

describe('DespachadorAvisosService — notificación al celular', () => {
  const entrada = (p: Partial<Fila> = {}) => fila({ tipo: 'ENTRADA', titulo: 'Entrada al plantel', ...p });

  it('la entrada sale al celular Y por correo', async () => {
    const { svc, filas, push, correo, whatsapp, dispositivos } = entorno({ filas: [entrada()], telefonos: ['d1', 'd2'] });
    await svc.despachar();
    expect(push.enviar).toHaveBeenCalledTimes(1);
    expect(push.enviar.mock.calls[0][1]).toMatchObject({ avisoId: 'a1', caducaEn: new Date(AHORA.getTime() + 60 * 60_000) });
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO', pushEn: AHORA });
    expect(dispositivos.anotarUso).toHaveBeenCalledWith(['d1', 'd2'], AHORA);
  });

  it('sin la app sale por correo, y no se intenta el celular', async () => {
    const { svc, filas, push, correo } = entorno({ filas: [entrada()] });
    await svc.despachar();
    expect(push.enviar).not.toHaveBeenCalled();
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO' });
    expect(filas[0].pushEn).toBeUndefined();
  });

  it('si el correo falla y se reintenta, el celular no vuelve a sonar', async () => {
    const { svc, filas, push, correo } = entorno({
      filas: [entrada()],
      telefonos: ['d1'],
      correo: { ok: false, error: 'HTTP 500' },
    });
    await svc.despachar();
    expect(filas[0]).toMatchObject({ estado: 'PENDIENTE', pushEn: AHORA });
    filas[0].proximoIntentoEn = AHORA;
    await svc.despachar();
    expect(push.enviar).toHaveBeenCalledTimes(1);
    expect(correo.enviar).toHaveBeenCalledTimes(2);
  });

  it('si el correo falla del todo o no está contratado, el aviso salió por el celular', async () => {
    const roto = entorno({ filas: [entrada()], telefonos: ['d1'], correo: { ok: false, permanente: true, error: 'sin dominio' } });
    await roto.svc.despachar();
    expect(roto.filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'PUSH', error: 'sin dominio' });

    const sin = entorno({ filas: [entrada()], telefonos: ['d1'], correo: { ok: true, skipped: true } });
    const r = await sin.svc.despachar();
    expect(sin.filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'PUSH', error: null });
    expect(r.soloPortal).toBe(0);
  });

  it('una fila que ya sonó y caduca esperando el correo no queda como descartada', async () => {
    const hace2h = new Date(AHORA.getTime() - 2 * 3600_000);
    const { svc, filas } = entorno({ filas: [entrada({ creadoEn: hace2h, pushEn: hace2h, intentos: 3 })], telefonos: ['d1'] });
    await svc.despachar();
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'PUSH', enviadaEn: hace2h });
  });

  it('el fallo del celular no impide el correo', async () => {
    const { svc, filas } = entorno({ filas: [entrada()], telefonos: ['d1'], push: { ok: false, error: 'HTTP 503' } });
    await svc.despachar();
    expect(filas[0]).toMatchObject({ estado: 'ENVIADO', canal: 'CORREO' });
    expect(filas[0].pushEn).toBeUndefined();
  });

  it('quien solo quiere el celular: un fallo temporal se reintenta, no se da por entregado', async () => {
    const { svc, filas } = entorno({
      filas: [entrada()],
      telefonos: ['d1'],
      push: { ok: false, error: 'HTTP 503' },
      preferencias: [{ tutorId: 'tu1', tipo: 'ENTRADA', canales: ['INAPP', 'PUSH'] }],
    });
    await svc.despachar();
    expect(filas[0]).toMatchObject({ estado: 'PENDIENTE', canal: 'PUSH', error: 'HTTP 503' });
  });

  it('quien lo apagó no recibe nada en el celular', async () => {
    const { svc, push } = entorno({
      filas: [entrada()],
      telefonos: ['d1'],
      preferencias: [{ tutorId: 'tu1', tipo: 'ENTRADA', canales: ['INAPP', 'CORREO'] }],
    });
    await svc.despachar();
    expect(push.enviar).not.toHaveBeenCalled();
  });

  it('retira los teléfonos que ya no tienen la app', async () => {
    const { svc, dispositivos } = entorno({
      filas: [entrada()],
      telefonos: ['d1', 'd2'],
      push: { ok: true, dispositivosMuertos: ['d1'] },
    });
    await svc.despachar();
    expect(dispositivos.retirarMuertos).toHaveBeenCalledWith(['d1']);
    expect(dispositivos.anotarUso).toHaveBeenCalledWith(['d2'], AHORA);
  });
});
