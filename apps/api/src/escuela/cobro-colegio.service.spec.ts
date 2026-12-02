import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { CobroColegioService } from './cobro-colegio.service';

/** COBRO EN LÍNEA de colegiaturas: Stripe Connect (cargos directos) y MP Marketplace. */

const tutor = {
  id: 'u-tut',
  rol: 'TUTOR',
  email: 't@x.mx',
  tenantId: 't1',
  tutorId: 'tu-1',
} as UsuarioActual;
const admin = { id: 'u-adm', rol: 'ADMIN', email: 'a@x.mx', tenantId: 't1' } as UsuarioActual;
const AHORA = new Date('2026-09-20T16:00:00Z');
const respuesta = (cuerpo: unknown, ok = true) =>
  ({ ok, status: ok ? 200 : 400, json: async () => cuerpo }) as unknown as Response;

function armar() {
  const tx: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    pagoColegio: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pg-1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma: any = {
    cuentaCobroColegio: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'cc-1',
        tenantId: 't1',
        proveedor: 'STRIPE',
        estado: 'ACTIVA',
        cobrosHabilitados: true,
        stripeAccountId: 'acct_colegio',
      }),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      upsert: jest.fn(),
    },
    pagoColegio: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  const colegiaturas: any = {
    exigirCobranza: jest.fn(),
    alumnosQuePuedePagar: jest.fn().mockResolvedValue(['al-1']),
    pagosAbiertosDe: jest.fn().mockResolvedValue([]),
    lineasParaCobrar: jest.fn().mockResolvedValue({
      lineas: [
        {
          cargoId: 'c-1',
          alumnoId: 'al-1',
          descripcion: 'Colegiatura septiembre 2026',
          baseCentavos: 450_000,
          descuentoCentavos: 0,
          recargoCentavos: 0,
          totalCentavos: 450_000,
        },
      ],
      totalCentavos: 450_000,
      moneda: 'MXN',
      config: { comisionBps: 100, comisionMinCentavos: 0 },
    }),
    saldar: jest.fn().mockResolvedValue({ folio: 7, requiereDevolucion: false }),
    config: jest.fn().mockResolvedValue({ comisionBps: 100 }),
  };
  const env: Record<string, string> = {
    STRIPE_SECRET_KEY: 'sk_test_x',
    PUBLIC_WEB_URL: 'https://colegio.mx',
    PUBLIC_API_URL: 'https://api.colegio.mx',
    PAGOS_CLAVE: 'x'.repeat(40),
    MP_CLIENT_ID: 'app',
    MP_CLIENT_SECRET: 'sec',
    MP_REDIRECT_URI: 'https://colegio.mx/cobranza/cuenta/mp',
  };
  const config = { get: jest.fn((k: string, d?: unknown) => env[k] ?? d ?? '') };
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  const svc = new CobroColegioService(prisma, config as never, colegiaturas, bitacora as never);
  return { prisma, tx, colegiaturas, svc };
}

describe('CobroColegioService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('cobra en la cuenta del colegio con la comisión de 1 % para la plataforma', async () => {
    const { tx, svc } = armar();
    const f = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({ id: 'cs_1', url: 'https://checkout.stripe.com/c' }));
    const r = await svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' }, AHORA);
    const init = f.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['Stripe-Account']).toBe('acct_colegio');
    const cuerpo = String(init.body);
    expect(cuerpo).toContain('payment_intent_data%5Bapplication_fee_amount%5D=4500');
    expect(cuerpo).toContain('metadata%5Btipo%5D=colegiatura');
    expect(tx.pagoColegio.create.mock.calls[0][0].data).toMatchObject({
      montoCentavos: 450_000,
      comisionCentavos: 4_500,
    });
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(r).toMatchObject({ checkoutUrl: 'https://checkout.stripe.com/c', reutilizada: false });
  });

  it('cobranza no abre pagos en línea a nombre de la familia', async () => {
    const { svc } = armar();
    await expect(
      svc.pagar('t1', admin, { cargoIds: ['c-1'], medio: 'STRIPE' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('si el colegio no terminó su alta, no se cobra', async () => {
    const { prisma, svc } = armar();
    prisma.cuentaCobroColegio.findUnique.mockResolvedValue({
      estado: 'PENDIENTE',
      cobrosHabilitados: false,
    });
    await expect(svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' })).rejects.toThrow(
      'todavía no acepta',
    );
  });

  it('la misma selección con una sesión abierta se reutiliza', async () => {
    const { colegiaturas, svc } = armar();
    colegiaturas.pagosAbiertosDe.mockResolvedValue([
      {
        id: 'pg-0',
        medio: 'STRIPE',
        checkoutUrl: 'https://u',
        expiraEn: new Date(AHORA.getTime() + 30 * 60_000),
        lineas: [{ cargoId: 'c-1' }],
      },
    ]);
    const f = jest.spyOn(global, 'fetch');
    const r = await svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' }, AHORA);
    expect(r).toMatchObject({ pagoId: 'pg-0', reutilizada: true });
    expect(f).not.toHaveBeenCalled();
  });

  it('dos pagos a la vez de los mismos cargos: el segundo recibe 409', async () => {
    const { colegiaturas, svc } = armar();
    colegiaturas.pagosAbiertosDe
      .mockResolvedValueOnce([]) // fuera del candado
      .mockResolvedValueOnce([{ id: 'pg-otro', lineas: [{ cargoId: 'c-1' }] }]); // dentro
    await expect(
      svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' }, AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('acredita solo si el monto cuadra con lo guardado', async () => {
    const { prisma, colegiaturas, svc } = armar();
    prisma.pagoColegio.findUnique.mockResolvedValue({
      id: 'pg-1',
      tenantId: 't1',
      estado: 'PENDIENTE',
      montoCentavos: 450_000,
      moneda: 'MXN',
    });
    const mal = await svc.aplicarPago('pg-1', {
      montoCentavos: 100,
      moneda: 'mxn',
      tenantId: 't1',
    });
    expect(mal.resultado).toBe('monto-no-cuadra');
    expect(colegiaturas.saldar).not.toHaveBeenCalled();
    const bien = await svc.aplicarPago('pg-1', {
      montoCentavos: 450_000,
      moneda: 'mxn',
      referencia: 'cs_1',
      tenantId: 't1',
    });
    expect(bien).toMatchObject({ aplicado: true, folio: 7 });
  });

  it('un aviso de Stripe de otra cuenta no salda cargos de este colegio', async () => {
    const { prisma, colegiaturas, svc } = armar();
    prisma.cuentaCobroColegio.findUnique.mockResolvedValue({
      id: 'cc-2',
      tenantId: 't-otro',
      stripeAccountId: 'acct_otro',
    });
    const r = await svc.webhookStripeConnect({
      type: 'checkout.session.completed',
      account: 'acct_otro',
      data: {
        object: {
          payment_status: 'paid',
          amount_total: 450_000,
          metadata: { tipo: 'colegiatura', pagoId: 'pg-1', tenantId: 't1' },
        },
      },
    });
    expect(r).toMatchObject({ ignorado: true, motivo: 'tenant-no-cuadra' });
    expect(colegiaturas.saldar).not.toHaveBeenCalled();
  });

  it('un pago de MP que cayó en otra cuenta no se acredita', async () => {
    const { prisma, svc } = armar();
    prisma.cuentaCobroColegio.findUnique.mockResolvedValue({
      id: 'cc-mp',
      estado: 'ACTIVA',
      mpUserId: '111',
      mpAccessTokenCifrado: svc.cifrar('APP_USR-colegio', 't1'),
      mpTokenExpiraEn: new Date(Date.now() + 90 * 86_400_000),
    });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      respuesta({
        status: 'approved',
        external_reference: 'pg-1',
        transaction_amount: 4500,
        currency_id: 'MXN',
        collector_id: 999,
      }),
    );
    const r = await svc.webhookMercadoPago('t1', { type: 'payment', data: { id: '123' } });
    expect(r).toMatchObject({ ignorado: true, motivo: 'otra-cuenta' });
  });

  it('los tokens de MP se guardan cifrados y atados al plantel', () => {
    const { svc } = armar();
    const c = svc.cifrar('APP_USR-secreto', 't1');
    expect(c).not.toContain('secreto');
    expect(svc.descifrar(c, 't1')).toBe('APP_USR-secreto');
    expect(() => svc.descifrar(c, 't-otro')).toThrow();
  });

  it('conectar MP con un «state» alterado o de otro plantel se rechaza', async () => {
    const { svc } = armar();
    const { url } = svc.urlMercadoPago('t1', admin);
    const state = new URL(url).searchParams.get('state')!;
    await expect(
      svc.conectarMercadoPago('t-otro', admin, 'abcdef123', state),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      svc.conectarMercadoPago('t1', admin, 'abcdef123', state + 'x'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('un vale OXXO en camino impide abrir otro pago de esos cargos', async () => {
    const { colegiaturas, svc } = armar();
    colegiaturas.pagosAbiertosDe.mockResolvedValue([
      {
        id: 'pg-0',
        tenantId: 't1',
        medio: 'STRIPE',
        idExterno: 'cs_0',
        creadoEn: new Date(0),
        lineas: [{ cargoId: 'c-1' }, { cargoId: 'c-2' }],
      },
    ]);
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({ error: {} }, false))
      .mockResolvedValueOnce(respuesta({ status: 'complete', payment_status: 'unpaid' }));
    await expect(
      svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' }, AHORA),
    ).rejects.toThrow('OXXO');
  });

  it('con cargos ajenos no se lee ni se cierra ninguna sesión de otra familia', async () => {
    const { colegiaturas, svc } = armar();
    colegiaturas.lineasParaCobrar.mockRejectedValue(
      new ForbiddenException('Algún cargo no es de tus hijos.'),
    );
    const f = jest.spyOn(global, 'fetch');
    await expect(
      svc.pagar('t1', tutor, { cargoIds: ['c-ajeno'], medio: 'STRIPE' }, AHORA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(colegiaturas.pagosAbiertosDe).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
  });

  it('un aviso de Stripe con otra sesión no salda el pago', async () => {
    const { prisma, colegiaturas, svc } = armar();
    prisma.pagoColegio.findUnique.mockResolvedValue({
      id: 'pg-1',
      tenantId: 't1',
      estado: 'PENDIENTE',
      medio: 'STRIPE',
      idExterno: 'cs_bueno',
      montoCentavos: 450_000,
      moneda: 'MXN',
    });
    const r = await svc.aplicarPago('pg-1', {
      montoCentavos: 450_000,
      moneda: 'mxn',
      referencia: 'cs_otro',
      tenantId: 't1',
    });
    expect(r.resultado).toBe('sesion-no-cuadra');
    expect(colegiaturas.saldar).not.toHaveBeenCalled();
  });

  it('sin moneda en el aviso no se acredita', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findUnique.mockResolvedValue({
      id: 'pg-1',
      tenantId: 't1',
      estado: 'PENDIENTE',
      medio: 'MERCADOPAGO',
      montoCentavos: 450_000,
      moneda: 'MXN',
    });
    const r = await svc.aplicarPago('pg-1', { montoCentavos: 450_000, tenantId: 't1' });
    expect(r.resultado).toBe('monto-no-cuadra');
  });

  it('con tarjeta no se cobra menos de $10', async () => {
    const { colegiaturas, svc } = armar();
    colegiaturas.lineasParaCobrar.mockResolvedValue({
      lineas: [],
      totalCentavos: 500,
      moneda: 'MXN',
      config: { comisionBps: 100, comisionMinCentavos: 0 },
    });
    await expect(
      svc.pagar('t1', tutor, { cargoIds: ['c-1'], medio: 'STRIPE' }, AHORA),
    ).rejects.toThrow('$10.00');
  });
});
