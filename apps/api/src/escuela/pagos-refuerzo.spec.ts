import { BadRequestException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PagosService } from './pagos.service';

/** Refuerzo de la pasarela: reintentos, sesiones abiertas, avisos perdidos, comprobante. */

const admin = { id: 'u-adm', rol: 'ADMIN', email: 'a@x.mx', tenantId: 't1' } as UsuarioActual;
const cargo = {
  id: 'cargo-1',
  tenantId: 't1',
  estado: 'PENDIENTE',
  quienPaga: 'FAMILIA',
  alumnoId: 'al-1',
  montoCentavos: 30000,
  moneda: 'MXN',
  alumno: { persona: { nombre: 'Sofía' } },
};

function armar() {
  const prisma: any = {
    cargoPlataforma: {
      findFirst: jest.fn().mockResolvedValue(cargo),
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    pagoIntento: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pi-n', ...data })),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pi-n', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(prisma));
  const env: Record<string, string> = {
    STRIPE_SECRET_KEY: 'sk_test_x',
    MERCADOPAGO_ACCESS_TOKEN: 'TEST-x',
    PUBLIC_WEB_URL: 'https://colegio.mx',
    PUBLIC_API_URL: 'https://api.colegio.mx',
  };
  const config = { get: jest.fn((k: string, d?: string) => env[k] ?? d ?? '') };
  const bitacora = { registrar: jest.fn() };
  const svc = new PagosService(prisma as never, config as never, bitacora as never);
  return { prisma, bitacora, svc };
}

const respuesta = (cuerpo: unknown, ok = true) =>
  ({ ok, status: ok ? 200 : 400, json: async () => cuerpo }) as unknown as Response;

describe('checkout con reintento', () => {
  afterEach(() => jest.restoreAllMocks());

  it('si hay una sesión abierta, la reutiliza en vez de abrir otra', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findFirst.mockResolvedValue({ id: 'pi-1', checkoutUrl: 'https://checkout.stripe.com/abc' });
    const f = jest.spyOn(global, 'fetch');
    const r = await svc.checkout('t1', 'cargo-1', 'STRIPE', admin);
    expect((r as { checkoutUrl?: string }).checkoutUrl).toBe('https://checkout.stripe.com/abc');
    expect(f).not.toHaveBeenCalled();
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
  });

  it('una sesión nueva expira las viejas y usa una llave propia (se puede reintentar)', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([{ id: 'pi-viejo', idExterno: 'cs_viejo' }]);
    const f = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({}))
      .mockResolvedValueOnce(respuesta({ id: 'cs_nuevo', url: 'https://checkout.stripe.com/nuevo' }));
    const r = await svc.checkout('t1', 'cargo-1', 'STRIPE', admin);
    expect(String(f.mock.calls[0][0])).toContain('/checkout/sessions/cs_viejo/expire');
    expect(prisma.pagoIntento.updateMany).toHaveBeenCalledWith({
      where: { id: 'pi-viejo', estado: { in: ['CREADO', 'PENDIENTE'] } },
      data: { estado: 'CANCELADO' },
    });
    expect(prisma.pagoIntento.create.mock.calls[0][0].data.idempotencyKey).toMatch(/^stripe:cargo-1:[0-9a-f]{12}$/);
    const cuerpo = String((f.mock.calls[1][1] as RequestInit).body);
    expect(cuerpo).toContain('expires_at=');
    expect((r as { checkoutUrl?: string }).checkoutUrl).toBe('https://checkout.stripe.com/nuevo');
  });

  it('Mercado Pago avisa a nuestra API y la preferencia caduca', async () => {
    const { svc } = armar();
    const f = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({ id: 'pref-1', init_point: 'https://mp.com/p' }));
    await svc.checkout('t1', 'cargo-1', 'MERCADOPAGO', admin);
    const enviado = JSON.parse(String((f.mock.calls[0][1] as RequestInit).body));
    expect(enviado.notification_url).toBe('https://api.colegio.mx/api/webhooks/pagos/mercadopago');
    expect(enviado.expires).toBe(true);
  });

  it('un cargo vencido también se puede pagar', async () => {
    const { prisma, svc } = armar();
    prisma.cargoPlataforma.findFirst.mockResolvedValue({ ...cargo, estado: 'VENCIDO' });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(respuesta({ id: 'cs', url: 'https://u' }));
    await expect(svc.checkout('t1', 'cargo-1', 'STRIPE', admin)).resolves.toBeDefined();
  });
});

describe('avisos de la pasarela', () => {
  it('una sesión de Stripe que venció deja el intento cancelado', async () => {
    const { prisma, svc } = armar();
    await svc.procesarWebhookStripe({ type: 'checkout.session.expired', data: { object: { metadata: { intentoId: 'pi-1' } } } });
    expect(prisma.pagoIntento.updateMany).toHaveBeenCalledWith({
      where: { id: 'pi-1', estado: { in: ['CREADO', 'PENDIENTE'] } },
      data: { estado: 'CANCELADO' },
    });
  });

  it('un aviso con otro plantel en el metadata no salda nada', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-1', tenantId: 't1', cargoId: 'cargo-1', estado: 'PENDIENTE', cargo });
    const r = await svc.aplicarPagoConfirmado('pi-1', { canal: 'pagoswebhook.stripe', tenantId: 't-otro' });
    expect(r.resultado).toBe('tenant-no-cuadra');
    expect(prisma.cargoPlataforma.updateMany).not.toHaveBeenCalled();
  });

  it('al saldar guarda monto, fecha y referencia del cobro', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-1', tenantId: 't1', cargoId: 'cargo-1', estado: 'PENDIENTE', cargo });
    await svc.aplicarPagoConfirmado('pi-1', { canal: 'pagoswebhook.stripe', montoCentavos: 30000, moneda: 'mxn', referencia: 'cs_1' });
    const datos = prisma.pagoIntento.updateMany.mock.calls.find((c: any[]) => c[0].data.estado === 'PAGADO')[0].data;
    expect(datos).toMatchObject({ montoCentavos: 30000, referenciaExterna: 'cs_1', pagadoEn: expect.any(Date) });
  });
});

describe('conciliación y comprobante', () => {
  afterEach(() => jest.restoreAllMocks());

  it('aplica un pago que Stripe tiene como pagado aunque el aviso no haya llegado', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([{ id: 'pi-1', proveedor: 'STRIPE', idExterno: 'cs_1' }]);
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-1', tenantId: 't1', cargoId: 'cargo-1', estado: 'PENDIENTE', cargo });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      respuesta({ id: 'cs_1', payment_status: 'paid', amount_total: 30000, currency: 'mxn' }),
    );
    const r = await svc.conciliar('t1', admin);
    expect(r).toMatchObject({ revisados: 1, aplicados: 1 });
  });

  it('el comprobante solo existe para un cargo pagado', async () => {
    const { prisma, svc } = armar();
    prisma.cargoPlataforma.findFirst.mockResolvedValue({ ...cargo, tenant: { nombre: 'Colegio' }, ciclo: { nombre: '2026-2027' }, intentos: [] });
    await expect(svc.comprobante('t1', 'cargo-1', admin)).rejects.toBeInstanceOf(BadRequestException);
  });
});
