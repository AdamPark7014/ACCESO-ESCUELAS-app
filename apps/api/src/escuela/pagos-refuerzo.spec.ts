import { BadRequestException, ConflictException } from '@nestjs/common';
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

  it('la sesión reutilizable tiene que seguir abierta al menos 5 minutos más', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findFirst.mockResolvedValue({ id: 'pi-1', checkoutUrl: 'https://u' });
    await svc.checkout('t1', 'cargo-1', 'STRIPE', admin);
    const where = prisma.pagoIntento.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ cargoId: 'cargo-1', estado: 'PENDIENTE', checkoutUrl: { not: null } });
    expect(where.expiraEn.gt.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
  });

  it('una sesión nueva expira las viejas y usa una llave propia (se puede reintentar)', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-viejo', idExterno: 'cs_viejo', proveedor: 'STRIPE', creadoEn: new Date(0), tenantId: 't1' },
    ]);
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

  it('dos «Pagar» a la vez: el segundo recibe 409 y no pisa al primero', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-vuelo', idExterno: null, proveedor: 'STRIPE', creadoEn: new Date(), tenantId: 't1' },
    ]);
    const f = jest.spyOn(global, 'fetch');
    await expect(svc.checkout('t1', 'cargo-1', 'STRIPE', admin)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.pagoIntento.updateMany).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
  });

  it('si el índice único ya tiene un intento abierto, 409 en vez de una segunda sesión', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    const f = jest.spyOn(global, 'fetch');
    await expect(svc.checkout('t1', 'cargo-1', 'STRIPE', admin)).rejects.toBeInstanceOf(ConflictException);
    expect(f).not.toHaveBeenCalled();
  });

  it('si Stripe no deja expirar porque ya se pagó, aplica el pago y no abre otra', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-viejo', idExterno: 'cs_viejo', proveedor: 'STRIPE', creadoEn: new Date(0), tenantId: 't1' },
    ]);
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-viejo', tenantId: 't1', cargoId: 'cargo-1', estado: 'PENDIENTE', cargo });
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({ error: {} }, false))
      .mockResolvedValueOnce(respuesta({ id: 'cs_viejo', status: 'complete', payment_status: 'paid', amount_total: 30000, currency: 'mxn' }));
    await expect(svc.checkout('t1', 'cargo-1', 'STRIPE', admin)).rejects.toThrow('ya se pagó');
    expect(prisma.cargoPlataforma.updateMany).toHaveBeenCalled();
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
  });

  it('un vale de OXXO en camino impide abrir otra sesión', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-viejo', idExterno: 'cs_viejo', proveedor: 'STRIPE', creadoEn: new Date(0), tenantId: 't1' },
    ]);
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({ error: {} }, false))
      .mockResolvedValueOnce(respuesta({ id: 'cs_viejo', status: 'complete', payment_status: 'unpaid' }));
    await expect(svc.checkout('t1', 'cargo-1', 'STRIPE', admin)).rejects.toThrow('OXXO');
    expect(prisma.pagoIntento.updateMany).not.toHaveBeenCalled();
  });

  it('pasar de Stripe a Mercado Pago cierra también el enlace de Stripe', async () => {
    const { prisma, svc } = armar();
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-viejo', idExterno: 'cs_viejo', proveedor: 'STRIPE', creadoEn: new Date(0), tenantId: 't1' },
    ]);
    const f = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(respuesta({}))
      .mockResolvedValueOnce(respuesta({ id: 'pref-1', init_point: 'https://mp.com/p' }));
    await svc.checkout('t1', 'cargo-1', 'MERCADOPAGO', admin);
    expect(String(f.mock.calls[0][0])).toContain('/checkout/sessions/cs_viejo/expire');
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

describe('conciliación: casos que se perdían', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sin llave de Stripe no deja sin revisar los de Mercado Pago', async () => {
    const { prisma, svc } = armar();
    (svc as any).config = { get: jest.fn((k: string, d?: string) => (k === 'STRIPE_SECRET_KEY' ? '' : k === 'MERCADOPAGO_ACCESS_TOKEN' ? 'TEST-x' : d ?? '')) };
    prisma.pagoIntento.findMany.mockResolvedValue([
      { id: 'pi-s', proveedor: 'STRIPE', idExterno: 'cs_1', estado: 'PENDIENTE' },
      { id: 'pi-m', proveedor: 'MERCADOPAGO', idExterno: 'pref', estado: 'CANCELADO' },
    ]);
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-m', tenantId: 't1', cargoId: 'cargo-1', estado: 'CANCELADO', cargo });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      respuesta({ results: [{ id: 9, transaction_amount: 300, currency_id: 'MXN' }] }),
    );
    const r = await svc.conciliar('t1', admin);
    expect(r).toMatchObject({ revisados: 2, aplicados: 1, errores: 1 });
    expect(prisma.pagoIntento.findMany.mock.calls[0][0].where.estado).toEqual({ in: ['PENDIENTE', 'CANCELADO', 'FALLIDO'] });
  });

  it('un tutor no corre la conciliación', async () => {
    const { svc } = armar();
    const tutor = { id: 'u-t', rol: 'TUTOR', email: 't@x.mx', tenantId: 't1' } as UsuarioActual;
    await expect(svc.conciliar('t1', tutor)).rejects.toThrow('administración');
  });

  it('el comprobante de un pago DEMO dice que es simulado', async () => {
    const { prisma, svc } = armar();
    prisma.cargoPlataforma.findFirst.mockResolvedValue({
      ...cargo,
      estado: 'PAGADO',
      pagoSimulado: true,
      tenant: { nombre: 'Colegio' },
      ciclo: { nombre: '2026-2027' },
      intentos: [{ id: 'pi-demo', proveedor: 'DEMO', montoCentavos: null, pagadoEn: null, referenciaExterna: null }],
    });
    const r = await svc.comprobante('t1', 'cargo-1', admin);
    expect(r.simulado).toBe(true);
  });
});
});

describe('la cuota de acceso desde la app', () => {
  afterEach(() => jest.restoreAllMocks());
  const tutor = { id: 'u-t', rol: 'TUTOR', email: 't@x.mx', tenantId: 't1', tutorId: 'tu1' } as UsuarioActual;

  function deTutor() {
    const a = armar();
    a.prisma.relacionTutorAlumno = {
      findMany: jest.fn().mockResolvedValue([{ alumnoId: 'al-1' }]),
      findUnique: jest.fn().mockResolvedValue({ tutorId: 'tu1' }),
    };
    return a;
  }

  it('trae solo lo que paga la familia de sus hijos, con las pasarelas que sí cobran', async () => {
    const { prisma, svc } = deTutor();
    prisma.cargoPlataforma.findMany = jest.fn().mockResolvedValue([
      {
        id: 'cargo-1', alumnoId: 'al-1', estado: 'PENDIENTE', montoCentavos: 20000, moneda: 'MXN', pagadoEn: null,
        alumno: { persona: { nombre: 'Sofía' } }, ciclo: { nombre: '2026-2027' },
      },
    ]);
    const r = await svc.cuotaDeLaFamilia('t1', tutor);
    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1', alumnoId: { in: ['al-1'] }, quienPaga: 'FAMILIA',
    });
    expect(r.mediosEnLinea).toEqual(['STRIPE', 'MERCADOPAGO']);
    expect(r.cargos[0]).toMatchObject({ alumno: 'Sofía', descripcion: 'Cuota de acceso 2026-2027', montoCentavos: 20000 });
  });

  it('al volver de la pasarela le pregunta a ella si el aviso no ha llegado', async () => {
    const { prisma, svc } = deTutor();
    const abierto = { id: 'pi-1', proveedor: 'STRIPE', idExterno: 'cs_1', estado: 'PENDIENTE' };
    prisma.cargoPlataforma.findFirst
      .mockResolvedValueOnce({ estado: 'PENDIENTE', intentos: [abierto] })
      .mockResolvedValueOnce({ estado: 'PAGADO', intentos: [{ ...abierto, estado: 'PAGADO' }] });
    prisma.pagoIntento.findUnique.mockResolvedValue({ id: 'pi-1', tenantId: 't1', cargoId: 'cargo-1', estado: 'PENDIENTE', cargo });
    const f = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      respuesta({ id: 'cs_1', payment_status: 'paid', amount_total: 30000, currency: 'mxn' }),
    );
    await expect(svc.estadoDeCuota('t1', 'cargo-1', tutor)).resolves.toEqual({ cargoId: 'cargo-1', estado: 'PAGADO' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('el estado de un cargo que no es de sus hijos no existe para él', async () => {
    const { prisma, svc } = deTutor();
    prisma.cargoPlataforma.findFirst.mockResolvedValue(null);
    await expect(svc.estadoDeCuota('t1', 'ajeno', tutor)).rejects.toMatchObject({ status: 404 });
    expect(prisma.cargoPlataforma.findFirst.mock.calls[0][0].where.AND[0]).toMatchObject({ alumnoId: { in: ['al-1'] } });
  });

  it('desde la app la pasarela regresa a una página que no pide sesión; desde la web, a Cobranza', async () => {
    const vuelta = async (origen?: string) => {
      const { svc } = deTutor();
      const f = jest.spyOn(global, 'fetch').mockResolvedValueOnce(respuesta({ id: 'cs_n', url: 'https://checkout.stripe.com/n' }));
      await svc.checkout('t1', 'cargo-1', 'STRIPE', tutor, '', origen);
      const url = (f.mock.calls.at(-1)![1]!.body as URLSearchParams).get('success_url');
      f.mockRestore();
      return url;
    };
    expect(await vuelta('APP')).toBe('https://colegio.mx/pago-listo?pago=ok');
    expect(await vuelta()).toBe('https://colegio.mx/cobranza?pago=ok&cargo=cargo-1');
  });
});
