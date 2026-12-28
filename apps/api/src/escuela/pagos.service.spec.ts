import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PagosService } from './pagos.service';

function prismaMock() {
  const prisma: any = {
    usuario: { findUnique: jest.fn() },
    relacionTutorAlumno: { findUnique: jest.fn(), findMany: jest.fn() },
    // El buscador pliega acentos con SQL crudo: Prisma no sabe hacerlo y
    // «martinez» no encontraba a veinte Martínez. Ver `dominio/busqueda.ts`.
    $queryRaw: jest.fn().mockResolvedValue([]),
    cargoPlataforma: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn(),
      groupBy: jest.fn(),
      aggregate: jest.fn(),
    },
    pagoIntento: {
      findUnique: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn(),
  };
  // Soporta tanto el arreglo de promesas (código viejo) como el callback
  // interactivo que usa updateMany condicional.
  prisma.$transaction.mockImplementation(async (ops: unknown) => {
    if (typeof ops === 'function') return (ops as (tx: typeof prisma) => Promise<unknown>)(prisma);
    return Promise.all(ops as Promise<unknown>[]);
  });
  return prisma;
}

function configMock(env: Record<string, string> = {}) {
  return {
    get: jest.fn((k: string, def?: string) => env[k] ?? def ?? ''),
  };
}

function bitacoraMock() {
  return { registrar: jest.fn(async () => undefined) };
}

/**
 * La simulación está apagada por omisión, así que la mayoría de las pruebas de
 * DEMO tienen que encenderla a propósito — que es exactamente lo que se quería
 * conseguir: si una prueba no la enciende, no hay simulación.
 */
const CON_SIMULACION = { PAGOS_SIMULACION: '1' };
const MOTIVO_OK = 'piloto del colegio, sin pasarela todavía';

function servicio(env: Record<string, string> = {}) {
  const prisma = prismaMock();
  const bitacora = bitacoraMock();
  const svc = new PagosService(prisma as never, configMock(env) as never, bitacora as never);
  return { svc, prisma, bitacora };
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

const cargoBase = {
  id: 'cargo-1',
  tenantId: 't1',
  alumnoId: 'al-1',
  estado: 'PENDIENTE',
  quienPaga: 'FAMILIA',
  montoCentavos: 30_000,
  moneda: 'MXN',
  alumno: { persona: { nombre: 'Ana' } },
};

describe('PagosService', () => {
  it('DEMO checkout es idempotente por idempotencyKey demo:cargoId', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    const intento = {
      id: 'pi-1',
      cargoId: 'cargo-1',
      proveedor: 'DEMO',
      estado: 'PAGADO',
      idempotencyKey: 'demo:cargo-1',
    };
    prisma.pagoIntento.findUnique.mockResolvedValue(intento);
    prisma.cargoPlataforma.update.mockResolvedValue({ ...cargoBase, estado: 'PAGADO' });

    const quien = actor({ id: 'u1', rol: 'ADMIN' });
    const a = await svc.checkout('t1', 'cargo-1', 'DEMO', quien, MOTIVO_OK);
    const b = await svc.checkout('t1', 'cargo-1', 'DEMO', quien, MOTIVO_OK);

    expect(a.intento.idempotencyKey).toBe('demo:cargo-1');
    expect(b.intento.idempotencyKey).toBe('demo:cargo-1');
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
    expect(a.modo).toBe('DEMO');
  });

  it('DEMO crea intento y marca PAGADO cuando no existe key', async () => {
    const { svc, prisma, bitacora } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.pagoIntento.findUnique.mockResolvedValue(null);
    prisma.pagoIntento.create.mockResolvedValue({
      id: 'pi-new',
      idempotencyKey: 'demo:cargo-1',
      estado: 'PAGADO',
      proveedor: 'DEMO',
    });
    prisma.cargoPlataforma.update.mockResolvedValue({ ...cargoBase, estado: 'PAGADO' });

    const out = await svc.checkout(
      't1',
      'cargo-1',
      'DEMO',
      actor({ id: 'u1', rol: 'ADMIN' }),
      MOTIVO_OK,
    );

    expect(out.modo).toBe('DEMO');
    expect((out as { simulado?: boolean }).simulado).toBe(true);
    expect(prisma.pagoIntento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idempotencyKey: 'demo:cargo-1',
          proveedor: 'DEMO',
          estado: 'PAGADO',
        }),
      }),
    );
    // El rastro que condonar tiene en columnas, esto lo tiene en bitácora.
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'cobranza.pago-simulado',
        detalle: expect.objectContaining({ cargoId: 'cargo-1', motivo: MOTIVO_OK }),
      }),
    );
  });

  /**
   * ESTA PRUEBA CAMBIÓ DE DESENLACE, A PROPÓSITO.
   *
   * Se llamaba «STRIPE sin key cae a DEMO y nunca llama fetch a Stripe» y
   * documentaba el atajo de piloto. Tenía dos mitades y solo una era buena:
   *
   *  · «nunca llama fetch a Stripe» es defensa en profundidad y se conserva
   *    intacta — es la aserción que impide mandar una petición sin credencial.
   *  · «cae a DEMO» era el agujero: convertía la falta de configuración en la
   *    orden de saldar un cargo de $300. Con el tutor ya estaba cortado; con
   *    el personal seguía vivo y se reprodujo en vivo (HTTP 201, cargo a
   *    PAGADO). Ahora es 503 y el cargo no se toca.
   *
   * El piloto sin pasarela no desaparece: se pide por su nombre
   * (`proveedor: 'DEMO'`) con `PAGOS_SIMULACION=1` y motivo. Ver
   * `assertSimulacionPermitida`.
   */
  it('STRIPE sin key NO cae a DEMO: 503, sin tocar el cargo y sin llamar a Stripe', async () => {
    const { svc, prisma } = servicio({ STRIPE_SECRET_KEY: '' });
    const fetchSpy = jest.spyOn(global, 'fetch' as never).mockImplementation(() => {
      throw new Error('no debe llamar Stripe');
    });
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);

    await expect(
      svc.checkout('t1', 'cargo-1', 'STRIPE', actor({ id: 'u1', rol: 'ADMIN' })),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('condonar exige motivo >= 8 caracteres', async () => {
    const { svc, prisma } = servicio();
    await expect(
      svc.condonar('t1', 'cargo-1', 'corto', actor({ id: 'u1', rol: 'ADMIN' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cargoPlataforma.findFirst).not.toHaveBeenCalled();
  });

  it('TUTOR no puede condonar', async () => {
    const { svc, prisma } = servicio();
    await expect(
      svc.condonar(
        't1',
        'cargo-1',
        'beca completa por mérito',
        actor({ id: 'u-tutor', rol: 'TUTOR', tutorId: 'tut-1' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.findFirst).not.toHaveBeenCalled();
  });

  it('condonar con motivo válido marca CONDONADO', async () => {
    const { svc, prisma } = servicio();
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.cargoPlataforma.update.mockResolvedValue({
      ...cargoBase,
      estado: 'CONDONADO',
      motivoCondonacion: 'beca completa',
    });

    const out = await svc.condonar(
      't1',
      'cargo-1',
      'beca completa',
      actor({ id: 'admin-1', rol: 'DIRECTOR' }),
    );

    expect(out.estado).toBe('CONDONADO');
    expect(prisma.cargoPlataforma.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          estado: 'CONDONADO',
          motivoCondonacion: 'beca completa',
          condonadoPorId: 'admin-1',
        }),
      }),
    );
  });

  it('TUTOR no paga cargo quienPaga=ESCUELA', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue({
      ...cargoBase,
      quienPaga: 'ESCUELA',
    });
    await expect(
      svc.checkout(
        't1',
        'cargo-1',
        'DEMO',
        actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('TUTOR no paga cargo de alumno ajeno', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.usuario.findUnique.mockResolvedValue({ tutorId: 'tut-1' });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue(null);
    await expect(
      svc.checkout(
        't1',
        'cargo-1',
        'DEMO',
        actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  /**
   * Las dos mitades del mismo agujero, encontrado probando la API en vivo: un
   * tutor marcaba su propio cargo de $300 como PAGADO sin que entrara un peso.
   */
  it('TUTOR no puede pedir DEMO sobre su propio cargo', async () => {
    // Con la simulación ENCENDIDA, que es el caso peligroso: aunque el
    // servidor la permita, para una familia sigue siendo 403.
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.usuario.findUnique.mockResolvedValue({ tutorId: 'tut-1' });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue({
      tutorId: 'tut-1',
      alumnoId: cargoBase.alumnoId,
    });
    await expect(
      svc.checkout(
        't1',
        'cargo-1',
        'DEMO',
        actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' }),
        MOTIVO_OK,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
  });

  it('TUTOR con STRIPE y sin key NO cae a DEMO: 503, y el cargo sigue pendiente', async () => {
    const { svc, prisma } = servicio();
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.usuario.findUnique.mockResolvedValue({ tutorId: 'tut-1' });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue({
      tutorId: 'tut-1',
      alumnoId: cargoBase.alumnoId,
    });
    await expect(
      svc.checkout('t1', 'cargo-1', 'STRIPE', actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' })),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    // Lo que de verdad importa: nadie escribió PAGADO.
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('verificarFirmaStripe rechaza sin secreto o firma mala', () => {
    const { svc: sin } = servicio();
    expect(() => sin.verificarFirmaStripe('{}', 't=1,v1=abc')).toThrow(
      /STRIPE_WEBHOOK_SECRET/,
    );

    const { svc: con } = servicio({ STRIPE_WEBHOOK_SECRET: 'whsec_test' });
    expect(() => con.verificarFirmaStripe('{"a":1}', undefined)).toThrow(/Falta Stripe-Signature/);
    // `t=1` es 1970: antes esto pasaba la ventana porque no había ventana.
    expect(() => con.verificarFirmaStripe('{"a":1}', 't=1,v1=deadbeef')).toThrow(/caducada/);
    expect(() =>
      con.verificarFirmaStripe('{"a":1}', `t=${Math.floor(Date.now() / 1000)},v1=deadbeef`),
    ).toThrow(/Firma Stripe inválida/);
  });

  it('verificarFirmaMercadoPago exige x-signature; sin secret solo avisa fuera de prod', () => {
    const { svc } = servicio();
    expect(() => svc.verificarFirmaMercadoPago({}, '1')).toThrow(/x-signature/);
    expect(() =>
      svc.verificarFirmaMercadoPago({ 'x-signature': 'ts=1,v1=abc' }, '1'),
    ).not.toThrow();
  });

  it('verificarFirmaMercadoPago en producción sin secret falla cerrado', () => {
    const { svc } = servicio({ NODE_ENV: 'production' });
    expect(() =>
      svc.verificarFirmaMercadoPago({ 'x-signature': 'ts=1,v1=abc' }, '1'),
    ).toThrow(/MERCADOPAGO_WEBHOOK_SECRET/);
  });

  /* ── Que la simulación no se cuele por descuido ──────────────────────── */

  it('sin PAGOS_SIMULACION, un ADMIN que pide DEMO recibe 403 y nada se escribe', async () => {
    const { svc, prisma } = servicio();
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);

    await expect(
      svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u1', rol: 'ADMIN' }), MOTIVO_OK),
    ).rejects.toThrow(/PAGOS_SIMULACION/);
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
  });

  it('en producción la simulación no existe ni con PAGOS_SIMULACION=1', async () => {
    const { svc, prisma } = servicio({ ...CON_SIMULACION, NODE_ENV: 'production' });
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);

    await expect(
      svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u1', rol: 'ADMIN' }), MOTIVO_OK),
    ).rejects.toThrow(/producción/);
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
  });

  it('dar por pagado sin cobrar exige motivo, igual que condonar', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);

    await expect(
      svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u1', rol: 'ADMIN' }), 'corto'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
  });

  it('un OPERADOR puede cobrar pero no dar por pagado sin cobrar', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);

    await expect(
      svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u-op', rol: 'OPERADOR' }), MOTIVO_OK),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.update).not.toHaveBeenCalled();
  });

  /* ── Webhooks: por aquí entra el dinero de verdad ────────────────────── */

  const intentoPendiente = {
    id: 'pi-1',
    tenantId: 't1',
    cargoId: 'cargo-1',
    estado: 'PENDIENTE',
    proveedor: 'STRIPE',
    cargo: { ...cargoBase, estado: 'PENDIENTE', condonadoEn: null, motivoCondonacion: null },
  };

  it('el mismo aviso dos veces solo aplica una: la segunda no escribe nada', async () => {
    const { svc, prisma } = servicio();
    prisma.pagoIntento.findUnique
      .mockResolvedValueOnce(intentoPendiente)
      .mockResolvedValueOnce({ ...intentoPendiente, estado: 'PAGADO' });

    const uno = await svc.aplicarPagoConfirmado('pi-1', { canal: 'pagoswebhook.stripe' });
    const dos = await svc.aplicarPagoConfirmado('pi-1', { canal: 'pagoswebhook.stripe' });

    expect(uno.resultado).toBe('aplicado');
    expect(dos.resultado).toBe('aviso-repetido');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('un pago sobre un cargo ya PAGADO por otro intento no lo pisa: queda marcado como duplicado', async () => {
    const { svc, prisma, bitacora } = servicio();
    const pagadoEn = new Date('2026-09-01T10:00:00Z');
    prisma.pagoIntento.findUnique.mockResolvedValue({
      ...intentoPendiente,
      id: 'pi-2',
      cargo: { ...intentoPendiente.cargo, estado: 'PAGADO', pagadoEn },
    });

    const out = await svc.aplicarPagoConfirmado('pi-2', { canal: 'pagoswebhook.stripe' });

    expect(out.resultado).toBe('cobro-duplicado');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ exito: false, codigo: 409 }),
    );
  });

  it('un pago sobre un cargo CONDONADO no borra la condonación', async () => {
    const { svc, prisma, bitacora } = servicio();
    prisma.pagoIntento.findUnique.mockResolvedValue({
      ...intentoPendiente,
      cargo: {
        ...intentoPendiente.cargo,
        estado: 'CONDONADO',
        motivoCondonacion: 'beca completa por mérito',
        condonadoEn: new Date('2026-08-01T00:00:00Z'),
      },
    });

    const out = await svc.aplicarPagoConfirmado('pi-1', { canal: 'pagoswebhook.mercadopago' });

    expect(out.resultado).toBe('cargo-condonado');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'pagoswebhook.mercadopago', exito: false }),
    );
  });

  it('si el importe confirmado no cuadra con el cargo, no se salda nada', async () => {
    const { svc, prisma } = servicio();
    prisma.pagoIntento.findUnique.mockResolvedValue(intentoPendiente);

    const out = await svc.aplicarPagoConfirmado('pi-1', {
      canal: 'pagoswebhook.stripe',
      montoCentavos: 100,
      moneda: 'mxn',
    });

    expect(out.resultado).toBe('monto-no-cuadra');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.pagoIntento.update).not.toHaveBeenCalled();
  });

  it('un cargo VENCIDO sí se salda: vencer no borra la deuda', async () => {
    const { svc, prisma } = servicio();
    prisma.pagoIntento.findUnique.mockResolvedValue({
      ...intentoPendiente,
      cargo: { ...intentoPendiente.cargo, estado: 'VENCIDO' },
    });

    const out = await svc.aplicarPagoConfirmado('pi-1', {
      canal: 'pagoswebhook.stripe',
      montoCentavos: 30_000,
      moneda: 'MXN',
    });

    expect(out.resultado).toBe('aplicado');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  /**
   * OXXO: la sesión se «completa» cuando se imprime el vale, no cuando se
   * paga. En México eso no es un caso raro.
   */
  it('checkout.session.completed con payment_status unpaid NO salda el cargo', async () => {
    const { svc, prisma } = servicio();

    const out = await svc.procesarWebhookStripe({
      type: 'checkout.session.completed',
      data: { object: { payment_status: 'unpaid', metadata: { intentoId: 'pi-1' } } },
    });

    expect(out).toMatchObject({ ignorado: true, motivo: 'pago-no-confirmado' });
    expect(prisma.pagoIntento.findUnique).not.toHaveBeenCalled();
  });

  it('async_payment_succeeded sí salda el cargo del vale', async () => {
    const { svc, prisma } = servicio();
    prisma.pagoIntento.findUnique.mockResolvedValue(intentoPendiente);

    const out = await svc.procesarWebhookStripe({
      type: 'checkout.session.async_payment_succeeded',
      data: {
        object: {
          payment_status: 'paid',
          amount_total: 30_000,
          currency: 'mxn',
          metadata: { intentoId: 'pi-1' },
        },
      },
    });

    expect(out).toMatchObject({ ok: true, resultado: 'aplicado' });
  });

  /* ── Paginación ──────────────────────────────────────────────────────── */

  it('sin parámetros devuelve el arreglo completo, como hasta hoy', async () => {
    const { svc, prisma } = servicio();
    prisma.cargoPlataforma.findMany.mockResolvedValue([
      { ...cargoBase, estado: 'PAGADO', intentos: [{ proveedor: 'DEMO', estado: 'PAGADO' }] },
    ]);

    const out = await svc.listarCargos('t1', actor({ id: 'u1', rol: 'ADMIN' }));

    expect(Array.isArray(out)).toBe(true);
    expect(prisma.cargoPlataforma.count).not.toHaveBeenCalled();
    // Lo simulado se marca, aunque en la fila del cargo no se distinga.
    expect((out as Array<{ simulado: boolean }>)[0]!.simulado).toBe(true);
  });

  it('con porPagina devuelve el sobre de PaginacionDto con total y agregados en centavos', async () => {
    const { svc, prisma } = servicio();
    prisma.cargoPlataforma.findMany.mockResolvedValue([{ ...cargoBase, intentos: [] }]);
    prisma.cargoPlataforma.count.mockResolvedValue(201);
    prisma.cargoPlataforma.groupBy.mockResolvedValue([
      { estado: 'PAGADO', _count: { _all: 76 }, _sum: { montoCentavos: 2_280_000 } },
      { estado: 'PENDIENTE', _count: { _all: 77 }, _sum: { montoCentavos: 2_310_000 } },
      { estado: 'VENCIDO', _count: { _all: 24 }, _sum: { montoCentavos: 720_000 } },
      { estado: 'CONDONADO', _count: { _all: 24 }, _sum: { montoCentavos: 720_000 } },
    ]);
    prisma.cargoPlataforma.aggregate.mockResolvedValue({
      _count: { _all: 1 },
      _sum: { montoCentavos: 30_000 },
    });

    const out = (await svc.listarCargos('t1', actor({ id: 'u1', rol: 'ADMIN' }), {
      porPagina: 50,
    })) as unknown as {
      total: number;
      pagina: number;
      porPagina: number;
      lista: unknown[];
      paginas: number;
      totales: Record<string, number>;
    };

    // Mismos nombres que `dto/paginacion.dto.ts`: un solo dialecto en la API.
    expect(out.total).toBe(201);
    expect(out.pagina).toBe(1);
    expect(out.porPagina).toBe(50);
    expect(out.lista).toHaveLength(1);
    expect(out.paginas).toBe(5);
    expect(out.totales.emitidoCentavos).toBe(6_030_000);
    expect(out.totales.cobradoCentavos).toBe(2_280_000);
    expect(out.totales.porCobrarCentavos).toBe(3_030_000);
    expect(out.totales.condonadoCentavos).toBe(720_000);
    expect(out.totales.simuladoCentavos).toBe(30_000);
  });
});

/**
 * El buscador de cobranza y el alcance del tutor tienen que SUMARSE.
 *
 * `alcanceDeCargos` limita a un TUTOR a `alumnoId: { in: sus hijos }`. Cuando
 * la búsqueda por texto pasó a resolverse con identificadores —para poder
 * plegar acentos— quedó a un paso de esparcirse al mismo nivel y **sustituir**
 * ese límite: un papá tecleando un apellido habría visto los cargos de todo el
 * colegio. El typecheck no ve esa diferencia; esta prueba sí.
 */
describe('buscar en cobranza no rompe el alcance del tutor', () => {
  function conBusqueda(ids: string[]) {
    const prisma = prismaMock();
    prisma.$queryRaw = jest.fn().mockResolvedValue(ids.map((id) => ({ id })));
    prisma.relacionTutorAlumno.findMany = jest
      .fn()
      .mockResolvedValue([{ alumnoId: 'hijo-1' }, { alumnoId: 'hijo-2' }]);
    prisma.usuario.findUnique.mockResolvedValue({ tutorId: 'tut-1' });
    prisma.cargoPlataforma.findMany.mockResolvedValue([]);
    return { prisma, svc: new PagosService(prisma as never, configMock() as never, bitacoraMock() as never) };
  }

  it('el tutor conserva su límite: los dos filtros conviven', async () => {
    const { prisma, svc } = conBusqueda(['hijo-1', 'ajeno-9']);

    await svc.listarCargos('t1', actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' }), {
      q: 'martinez',
    });

    const where = prisma.cargoPlataforma.findMany.mock.calls[0][0].where;
    // Su límite sigue en pie...
    expect(where.alumnoId).toEqual({ in: ['hijo-1', 'hijo-2'] });
    // ...y la búsqueda va aparte, sumándose. Nunca sustituyéndolo.
    expect(where.AND).toEqual([{ alumnoId: { in: ['hijo-1', 'ajeno-9'] } }]);
  });

  it('sin texto no se consulta el plegado ni se añade AND', async () => {
    const { prisma, svc } = conBusqueda([]);

    await svc.listarCargos('t1', actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' }));

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });
});

describe('PagosService: la persona del alumno viaja sin el estado del rostro (b)', () => {
  it('el checkout pide de la persona solo el nombre', async () => {
    const { svc, prisma } = servicio(CON_SIMULACION);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.pagoIntento.findUnique.mockResolvedValue({
      id: 'pi-1',
      cargoId: 'cargo-1',
      proveedor: 'DEMO',
      estado: 'PAGADO',
      idempotencyKey: 'demo:cargo-1',
    });
    prisma.cargoPlataforma.update.mockResolvedValue({ ...cargoBase, estado: 'PAGADO' });
    await svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u1', rol: 'ADMIN' }), MOTIVO_OK);
    expect(prisma.cargoPlataforma.findFirst.mock.calls[0][0].include.alumno.include.persona).toEqual({
      select: { nombre: true },
    });
  });
});

/**
 * Decisión de Adam, 05-12-2026 (a): en Cobranza la dirección con nivel o carrera ve SOLO los adeudos y la morosidad
 * de los alumnos de su recorte, en lectura. Ni los cargos, ni los nombres, ni los montos, ni los totales o KPIs del
 * plantel: todo se calcula sobre su recorte.
 */
describe('la dirección con nivel o carrera lee solo los adeudos de su recorte', () => {
  const DIRECCION = () => actor({ id: 'u-dir', rol: 'DIRECTOR' });
  const PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];
  const CARRERA = [{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }];

  function conAlcance(filas: unknown[]) {
    const { svc, prisma } = servicio();
    prisma.asignacionDeAlcance = { findMany: jest.fn().mockResolvedValue(filas) };
    prisma.cargoPlataforma.findMany.mockResolvedValue([]);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.cargoPlataforma.groupBy.mockResolvedValue([]);
    prisma.cargoPlataforma.aggregate.mockResolvedValue({ _count: { _all: 0 }, _sum: { montoCentavos: null } });
    return { svc, prisma };
  }

  it('la lista, el conteo y los totales llevan el mismo recorte por nivel', async () => {
    const { svc, prisma } = conAlcance(PRIMARIA);

    await svc.listarCargos('t1', DIRECCION(), { porPagina: 25 });

    const recorte = { OR: [{ nivel: { in: ['PRIMARIA'] } }] };
    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 't1', alumno: recorte });
    expect(prisma.cargoPlataforma.count.mock.calls[0][0].where).toMatchObject({ alumno: recorte });
    // Los KPIs del plantel son lo que más fácil se cuela: groupBy y aggregate también se recortan.
    expect(prisma.cargoPlataforma.groupBy.mock.calls[0][0].where).toMatchObject({ alumno: recorte });
    expect(prisma.cargoPlataforma.aggregate.mock.calls[0][0].where).toMatchObject({ alumno: recorte });
  });

  it('también sin paginar: el arreglo completo sale recortado', async () => {
    const { svc, prisma } = conAlcance(PRIMARIA);

    await svc.listarCargos('t1', DIRECCION());

    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where.alumno).toEqual({
      OR: [{ nivel: { in: ['PRIMARIA'] } }],
    });
  });

  it('una carrera recorta por el programa del grupo', async () => {
    const { svc, prisma } = conAlcance(CARRERA);

    await svc.listarCargos('t1', DIRECCION(), { porPagina: 25 });

    expect(prisma.cargoPlataforma.groupBy.mock.calls[0][0].where.alumno).toEqual({
      OR: [{ grupo: { is: { programaId: { in: ['prog-isc'] } } } }, { planEstudios: { is: { programaId: { in: ['prog-isc'] } } } }],
    });
  });

  it('el buscador no saca a otros niveles: el texto se SUMA al recorte, no lo sustituye', async () => {
    const { svc, prisma } = conAlcance(PRIMARIA);
    prisma.$queryRaw.mockResolvedValue([{ id: 'al-prim' }, { id: 'al-univ' }]);

    await svc.listarCargos('t1', DIRECCION(), { q: 'martinez', porPagina: 25 });

    const where = prisma.cargoPlataforma.findMany.mock.calls[0][0].where;
    expect(where.alumno).toEqual({ OR: [{ nivel: { in: ['PRIMARIA'] } }] });
    expect(where.AND).toEqual([{ alumnoId: { in: ['al-prim', 'al-univ'] } }]);
  });

  it('no regala los intentos de pago (enlaces y referencias de la pasarela)', async () => {
    const { svc, prisma } = conAlcance(PRIMARIA);
    prisma.cargoPlataforma.findMany.mockResolvedValue([
      { ...cargoBase, estado: 'VENCIDO', intentos: [{ proveedor: 'STRIPE', estado: 'PENDIENTE', urlCheckout: 'https://pasarela/x' }] },
    ]);

    const out = (await svc.listarCargos('t1', DIRECCION())) as Array<{ intentos: unknown[]; estado: string }>;

    expect(out).toHaveLength(1);
    expect(out[0]!.estado).toBe('VENCIDO');
    expect(out[0]!.intentos).toEqual([]);
  });

  it('sin nivel ni carrera asignados: 403 que dice a quién pedirlo, sin consultar cargos', async () => {
    const { svc, prisma } = conAlcance([]);

    await expect(svc.listarCargos('t1', DIRECCION(), { porPagina: 25 })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.findMany).not.toHaveBeenCalled();
    expect(prisma.cargoPlataforma.groupBy).not.toHaveBeenCalled();
  });

  it('administración, rectoría, caja y el plantel entero no se recortan ni consultan alcances', async () => {
    for (const usuario of [
      actor({ id: 'u-adm', rol: 'ADMIN' }),
      actor({ id: 'u-rec', rol: 'DIRECTOR', rolReal: 'RECTOR' }),
      actor({ id: 'u-caj', rol: 'DIRECTOR', rolReal: 'CAJA' }),
    ]) {
      const { svc, prisma } = conAlcance(PRIMARIA);
      await svc.listarCargos('t1', usuario, { porPagina: 25 });
      expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where.alumno).toBeUndefined();
      expect(prisma.cargoPlataforma.groupBy.mock.calls[0][0].where.alumno).toBeUndefined();
      expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
    }
  });

  it('conserva los intentos para quien sí cobra (administración)', async () => {
    const { svc, prisma } = conAlcance(PRIMARIA);
    prisma.cargoPlataforma.findMany.mockResolvedValue([
      { ...cargoBase, intentos: [{ proveedor: 'STRIPE', estado: 'PENDIENTE' }] },
    ]);

    const out = (await svc.listarCargos('t1', actor({ id: 'u-adm', rol: 'ADMIN' }))) as Array<{ intentos: unknown[] }>;

    expect(out[0]!.intentos).toHaveLength(1);
  });
});

describe('PagosService — el pago no depende de que alguien revise', () => {
  const intento = {
    id: 'in1',
    tenantId: 't1',
    cargoId: 'c1',
    estado: 'PENDIENTE',
    cargo: { id: 'c1', alumnoId: 'al1', montoCentavos: 20000, moneda: 'MXN', estado: 'PENDIENTE' },
  };

  function armar(encolar = jest.fn().mockResolvedValue({})) {
    const prisma = prismaMock();
    prisma.pagoIntento.findUnique.mockResolvedValue(intento);
    prisma.alumno = {
      findUnique: jest.fn().mockResolvedValue({
        persona: { nombre: 'Ana' },
        tutores: [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: null } }],
      }),
    };
    const svc = new PagosService(
      prisma as never,
      configMock({ STRIPE_SECRET_KEY: 'sk_test_x' }) as never,
      bitacoraMock() as never,
      { encolar } as never,
    );
    return { prisma, svc, encolar };
  }

  const aviso = { canal: 'pagoswebhook.stripe' as const, montoCentavos: 20000, moneda: 'mxn' };

  it('al acreditarse le confirma a la familia, una sola vez por pago y tutor', async () => {
    const { svc, encolar } = armar();
    await svc.aplicarPagoConfirmado('in1', aviso);
    expect(encolar).toHaveBeenCalledWith(
      expect.objectContaining({
        tutorId: 'tu1',
        tipo: 'COBRO',
        claveUnica: 'pago:in1:tu1',
        cuerpo: expect.stringContaining('Recibimos tu pago de Ana por $200.00'),
      }),
    );
  });

  it('si el aviso falla, el pago queda aplicado igual', async () => {
    const { svc } = armar(jest.fn().mockRejectedValue(new Error('cola caída')));
    await expect(svc.aplicarPagoConfirmado('in1', aviso)).resolves.toMatchObject({ aplicado: true });
  });

  it('la conciliación automática aplica un pago cuyo aviso se perdió', async () => {
    const { svc, prisma } = armar();
    prisma.pagoIntento.findMany
      .mockResolvedValueOnce([{ tenantId: 't1' }])
      .mockResolvedValueOnce([{ id: 'in1', proveedor: 'STRIPE', idExterno: 'cs_1', estado: 'PENDIENTE' }]);
    const f = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'cs_1', payment_status: 'paid', amount_total: 20000, currency: 'mxn' }),
    } as never);
    await svc.conciliarTodos();
    expect(prisma.cargoPlataforma.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estado: 'PAGADO' }) }),
    );
    f.mockRestore();
  });

  it('sin pasarela configurada la conciliación automática no consulta nada', async () => {
    const { svc, prisma } = servicio();
    await svc.conciliarTodos();
    expect(prisma.pagoIntento.findMany).not.toHaveBeenCalled();
  });
});
