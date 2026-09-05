import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PagosService } from './pagos.service';

function prismaMock() {
  return {
    usuario: { findUnique: jest.fn() },
    relacionTutorAlumno: { findUnique: jest.fn(), findMany: jest.fn() },
    cargoPlataforma: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    pagoIntento: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
}

function configMock(env: Record<string, string> = {}) {
  return {
    get: jest.fn((k: string, def?: string) => env[k] ?? def ?? ''),
  };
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
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const a = await svc.checkout('t1', 'cargo-1', 'DEMO', quien);
    const b = await svc.checkout('t1', 'cargo-1', 'DEMO', quien);

    expect(a.intento.idempotencyKey).toBe('demo:cargo-1');
    expect(b.intento.idempotencyKey).toBe('demo:cargo-1');
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
    expect(a.modo).toBe('DEMO');
  });

  it('DEMO crea intento y marca PAGADO cuando no existe key', async () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.pagoIntento.findUnique.mockResolvedValue(null);
    prisma.pagoIntento.create.mockResolvedValue({
      id: 'pi-new',
      idempotencyKey: 'demo:cargo-1',
      estado: 'PAGADO',
      proveedor: 'DEMO',
    });
    prisma.cargoPlataforma.update.mockResolvedValue({ ...cargoBase, estado: 'PAGADO' });

    const out = await svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u1', rol: 'ADMIN' }));

    expect(out.modo).toBe('DEMO');
    expect(prisma.pagoIntento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idempotencyKey: 'demo:cargo-1',
          proveedor: 'DEMO',
          estado: 'PAGADO',
        }),
      }),
    );
  });

  it('STRIPE sin key cae a DEMO y nunca llama fetch a Stripe', async () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock({ STRIPE_SECRET_KEY: '' }) as never);
    const fetchSpy = jest.spyOn(global, 'fetch' as never).mockImplementation(() => {
      throw new Error('no debe llamar Stripe');
    });
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.pagoIntento.findUnique.mockResolvedValue(null);
    prisma.pagoIntento.create.mockResolvedValue({
      id: 'pi',
      idempotencyKey: 'demo:cargo-1',
      estado: 'PAGADO',
    });
    prisma.cargoPlataforma.update.mockResolvedValue({ ...cargoBase, estado: 'PAGADO' });

    const out = await svc.checkout('t1', 'cargo-1', 'STRIPE', actor({ id: 'u1', rol: 'ADMIN' }));

    expect(out.modo).toBe('DEMO');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('condonar exige motivo >= 8 caracteres', async () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
    await expect(
      svc.condonar('t1', 'cargo-1', 'corto', actor({ id: 'u1', rol: 'ADMIN' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cargoPlataforma.findFirst).not.toHaveBeenCalled();
  });

  it('TUTOR no puede condonar', async () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
    prisma.cargoPlataforma.findFirst.mockResolvedValue(cargoBase);
    prisma.usuario.findUnique.mockResolvedValue({ tutorId: 'tut-1' });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue({
      tutorId: 'tut-1',
      alumnoId: cargoBase.alumnoId,
    });
    await expect(
      svc.checkout('t1', 'cargo-1', 'DEMO', actor({ id: 'u-t', rol: 'TUTOR', tutorId: 'tut-1' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.pagoIntento.create).not.toHaveBeenCalled();
  });

  it('TUTOR con STRIPE y sin key NO cae a DEMO: 503, y el cargo sigue pendiente', async () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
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
    const prisma = prismaMock();
    const sin = new PagosService(prisma as never, configMock() as never);
    expect(() => sin.verificarFirmaStripe('{}', 't=1,v1=abc')).toThrow(
      /STRIPE_WEBHOOK_SECRET/,
    );

    const con = new PagosService(
      prisma as never,
      configMock({ STRIPE_WEBHOOK_SECRET: 'whsec_test' }) as never,
    );
    expect(() => con.verificarFirmaStripe('{"a":1}', undefined)).toThrow(/Falta Stripe-Signature/);
    expect(() => con.verificarFirmaStripe('{"a":1}', 't=1,v1=deadbeef')).toThrow(
      /Firma Stripe inválida/,
    );
  });

  it('verificarFirmaMercadoPago exige x-signature; sin secret solo avisa', () => {
    const prisma = prismaMock();
    const svc = new PagosService(prisma as never, configMock() as never);
    expect(() => svc.verificarFirmaMercadoPago({}, '1')).toThrow(/x-signature/);
    expect(() =>
      svc.verificarFirmaMercadoPago({ 'x-signature': 'ts=1,v1=abc' }, '1'),
    ).not.toThrow();
  });
});
