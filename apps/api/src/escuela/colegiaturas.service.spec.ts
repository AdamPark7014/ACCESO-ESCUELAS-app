import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { ColegiaturasService, venceAlTerminarElDia } from './colegiaturas.service';

/** COLEGIATURAS — catálogo, cargos, becas, caja y estado de cuenta. */

const admin = { id: 'u-adm', rol: 'ADMIN', email: 'a@x.mx', tenantId: 't1' } as UsuarioActual;
const superAdmin = {
  id: 'u-sa',
  rol: 'SUPER_ADMIN',
  email: 's@x.mx',
  tenantId: null,
} as UsuarioActual;
const tutor = {
  id: 'u-tut',
  rol: 'TUTOR',
  email: 't@x.mx',
  tenantId: 't1',
  tutorId: 'tu-1',
} as UsuarioActual;
const alumno = {
  id: 'u-al',
  rol: 'ALUMNO',
  email: 'al@x.mx',
  tenantId: 't1',
  alumnoId: 'al-1',
} as UsuarioActual;
const AHORA = new Date('2026-09-20T16:00:00Z');
const config = {
  tenantId: 't1',
  comisionBps: 100,
  comisionMinCentavos: 0,
  recargoModo: 'PORCENTAJE',
  recargoValor: 1000,
  recargoDiasGracia: 5,
  recargoMensual: false,
  recargoTopeBps: 0,
  ultimoFolio: 41,
};

function armar() {
  const tx: any = {
    pagoColegio: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pg-1', ...data })),
      update: jest.fn(),
    },
    pagoColegioLinea: { findMany: jest.fn().mockResolvedValue([{ cargoId: 'c-1' }]) },
    cargoFamilia: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    configCobroColegio: { upsert: jest.fn().mockResolvedValue({ ...config, ultimoFolio: 42 }) },
  };
  const prisma: any = {
    configCobroColegio: {
      upsert: jest.fn().mockResolvedValue(config),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...config, ...data })),
    },
    conceptoCobro: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'co-1',
        nombre: 'Colegiatura',
        tipo: 'COLEGIATURA',
        montoCentavos: 450_000,
        moneda: 'MXN',
        nivel: 'PRIMARIA',
        becable: true,
      }),
      create: jest.fn(),
    },
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue({ id: 'ci-1' }) },
    alumno: {
      findMany: jest.fn().mockResolvedValue([{ id: 'al-1' }, { id: 'al-2' }]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    beca: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    cargoFamilia: {
      createMany: jest
        .fn()
        .mockImplementation(({ data }) => Promise.resolve({ count: data.length - 1 })),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    pagoColegio: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue([{ alumnoId: 'al-1' }]) },
    usuario: { findUnique: jest.fn() },
    cuentaCobroColegio: { findMany: jest.fn().mockResolvedValue([]) },
    planCobro: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  // Dentro de la transacción se lee lo mismo que fuera, más el candado.
  tx.$executeRaw = jest.fn().mockResolvedValue(1);
  tx.pagoColegio.findMany = prisma.pagoColegio.findMany;
  tx.cargoFamilia.findMany = prisma.cargoFamilia.findMany;
  tx.beca = prisma.beca;
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  return { prisma, tx, svc: new ColegiaturasService(prisma, bitacora as never) };
}

const pendiente = (over: Record<string, unknown> = {}) => ({
  id: 'c-1',
  tenantId: 't1',
  alumnoId: 'al-1',
  descripcion: 'Colegiatura septiembre 2026',
  estado: 'PENDIENTE',
  moneda: 'MXN',
  montoCentavos: 450_000,
  descuentoCentavos: 0,
  venceEn: new Date('2026-09-10T05:59:00Z'),
  concepto: { aplicaRecargo: true },
  ...over,
});

describe('ColegiaturasService', () => {
  it('la comisión de la plataforma no la cambia el colegio', async () => {
    const { svc } = armar();
    await expect(svc.guardarConfig('t1', admin, { comisionBps: 0 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.guardarConfig('t1', superAdmin, { comisionBps: 150 })).resolves.toMatchObject({
      comisionBps: 150,
    });
  });

  it('genera un cargo por alumno y mes, con la mejor beca, sin duplicar', async () => {
    const { prisma, svc } = armar();
    prisma.beca.findMany.mockResolvedValue([
      {
        id: 'b-1',
        alumnoId: 'al-1',
        tipo: 'PORCENTAJE',
        valor: 2500,
        tipos: ['COLEGIATURA'],
        desde: new Date('2026-08-01'),
        hasta: null,
      },
      {
        id: 'b-2',
        alumnoId: 'al-1',
        tipo: 'PORCENTAJE',
        valor: 5000,
        tipos: ['COLEGIATURA'],
        desde: new Date('2026-08-01'),
        hasta: null,
      },
    ]);
    const r = await svc.generarCargos('t1', admin, {
      conceptoId: 'co-1',
      periodos: [
        { periodo: '2026-09', venceEn: '2026-09-10T05:59:00Z' },
        { periodo: '2026-10', venceEn: '2026-10-10T05:59:00Z' },
      ],
    });
    const data = prisma.cargoFamilia.createMany.mock.calls[0][0];
    expect(data.skipDuplicates).toBe(true);
    expect(data.data).toHaveLength(4);
    const sofia = data.data.find((d: any) => d.alumnoId === 'al-1' && d.periodo === '2026-09');
    expect(sofia).toMatchObject({
      descuentoCentavos: 225_000,
      becaId: 'b-2',
      descripcion: 'Colegiatura septiembre 2026',
    });
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
      activo: true,
      nivel: 'PRIMARIA',
    });
    expect(r).toMatchObject({ creados: 3, omitidos: 1 });
  });

  it('no genera para alumnos de otro plantel', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-1' }]);
    await expect(
      svc.generarCargos('t1', admin, {
        conceptoId: 'co-1',
        periodos: [{ periodo: '2026-09', venceEn: '2026-09-10' }],
        alumnoIds: ['al-1', 'al-ajeno'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el tutor solo paga cargos de sus hijos', async () => {
    const { prisma, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([pendiente({ alumnoId: 'al-ajeno' })]);
    await expect(svc.lineasParaCobrar('t1', ['c-1'], ['al-1'], AHORA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('el monto a cobrar sale del servidor, con recargo si ya pasó la gracia', async () => {
    const { prisma, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([pendiente()]);
    const r = await svc.lineasParaCobrar('t1', ['c-1'], ['al-1'], AHORA);
    expect(r.totalCentavos).toBe(495_000);
    expect(r.lineas[0]).toMatchObject({ recargoCentavos: 45_000 });
  });

  it('bloque 4: un cargo que nació del plan cobra el recargo del plan, no el del colegio', async () => {
    const { prisma, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([
      pendiente({ planCobroId: 'plan-1', concepto: { aplicaRecargo: true, tipo: 'COLEGIATURA' } }),
    ]);
    prisma.planCobro.findMany.mockResolvedValue([
      { id: 'plan-1', recargoModo: 'FIJO', recargoValor: 20_000, recargoDiasGracia: 0, prontoPagoBps: 500, prontoPagoDias: 5 },
    ]);
    const r = await svc.lineasParaCobrar('t1', ['c-1'], ['al-1'], AHORA);
    expect(r.lineas[0]).toMatchObject({ descuentoCentavos: 0, recargoCentavos: 20_000, totalCentavos: 470_000 });
  });

  it('bloque 4: la colegiatura pagada con anticipación lleva el pronto pago del plan; la inscripción no', async () => {
    const { prisma, svc } = armar();
    const plan = { id: 'plan-1', recargoModo: 'NINGUNO', recargoValor: 0, recargoDiasGracia: 0, prontoPagoBps: 500, prontoPagoDias: 5 };
    prisma.planCobro.findMany.mockResolvedValue([plan]);
    const vence = new Date('2026-10-11T05:59:59Z');
    prisma.cargoFamilia.findMany.mockResolvedValue([
      pendiente({ venceEn: vence, planCobroId: 'plan-1', concepto: { aplicaRecargo: true, tipo: 'COLEGIATURA' } }),
    ]);
    const r = await svc.lineasParaCobrar('t1', ['c-1'], ['al-1'], AHORA);
    expect(r.lineas[0]).toMatchObject({ descuentoCentavos: 22_500, totalCentavos: 427_500 });
    prisma.cargoFamilia.findMany.mockResolvedValue([
      pendiente({ venceEn: vence, planCobroId: 'plan-1', concepto: { aplicaRecargo: true, tipo: 'INSCRIPCION' } }),
    ]);
    expect((await svc.lineasParaCobrar('t1', ['c-1'], ['al-1'], AHORA)).totalCentavos).toBe(450_000);
  });

  it('un cargo ya pagado no se vuelve a cobrar', async () => {
    const { prisma, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([pendiente({ estado: 'PAGADO' })]);
    await expect(svc.lineasParaCobrar('t1', ['c-1'], 'TODOS', AHORA)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('caja: registra el pago, le da folio consecutivo y devuelve el cambio', async () => {
    const { prisma, tx, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([pendiente()]);
    const r = await svc.registrarPagoCaja(
      't1',
      admin,
      { cargoIds: ['c-1'], medio: 'EFECTIVO', recibidoCentavos: 500_000 },
      AHORA,
    );
    expect(r).toMatchObject({ folio: 'R-000042', totalCentavos: 495_000, cambioCentavos: 5_000 });
    // La cajera y lo que entregó quedan en el pago: salen en el recibo, el historial y el corte.
    expect(tx.pagoColegio.create.mock.calls[0][0].data).toMatchObject({
      usuarioId: 'u-adm',
      recibidoCentavos: 500_000,
      medio: 'EFECTIVO',
    });
    expect(tx.cargoFamilia.updateMany.mock.calls[0][0].where).toEqual({
      id: 'c-1',
      tenantId: 't1',
      estado: 'PENDIENTE',
    });
  });

  it('caja no cobra si la familia tiene un pago en línea abierto', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findMany.mockResolvedValue([{ id: 'pg-x', lineas: [{ cargoId: 'c-1' }] }]);
    await expect(
      svc.registrarPagoCaja('t1', admin, { cargoIds: ['c-1'], medio: 'EFECTIVO' }, AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('una transferencia sin referencia no se registra', async () => {
    const { svc } = armar();
    await expect(
      svc.registrarPagoCaja('t1', admin, { cargoIds: ['c-1'], medio: 'TRANSFERENCIA' }, AHORA),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un alumno de secundaria no ve ni paga cargos (paga su familia)', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(null); // el filtro pide nivel UNIVERSIDAD
    await expect(svc.estadoDeCuenta('t1', alumno, undefined, AHORA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.alumno.findFirst.mock.calls[0][0].where).toMatchObject({ nivel: 'UNIVERSIDAD' });
  });

  it('el tutor no pide el estado de cuenta de un niño ajeno', async () => {
    const { svc } = armar();
    await expect(svc.estadoDeCuenta('t1', tutor, 'al-ajeno', AHORA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('el plan de pagos cancela el original y crea las parcialidades', async () => {
    const { prisma, tx, svc } = armar();
    prisma.cargoFamilia.findFirst.mockResolvedValue({
      ...pendiente(),
      planId: null,
      periodo: '2026-09',
      conceptoId: 'co-1',
      cicloId: null,
      becaId: null,
    });
    tx.cargoFamilia.createMany = jest.fn();
    const r = await svc.planDePagos('t1', admin, 'c-1', {
      parcialidades: 3,
      primerVence: '2026-09-30T05:59:00Z',
    });
    expect(tx.cargoFamilia.updateMany.mock.calls[0][0].data).toMatchObject({ estado: 'CANCELADO' });
    expect(tx.cargoFamilia.createMany.mock.calls[0][0].data).toHaveLength(3);
    expect(r.parcialidades.reduce((s, p) => s + p.montoCentavos, 0)).toBe(450_000);
  });

  it('no condona con un pago en línea abierto', async () => {
    const { prisma, svc } = armar();
    prisma.cargoFamilia.findFirst.mockResolvedValue(pendiente());
    prisma.pagoColegio.findMany.mockResolvedValue([{ id: 'pg-x', lineas: [{ cargoId: 'c-1' }] }]);
    await expect(svc.condonar('t1', admin, 'c-1', 'beca de emergencia')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('el recibo de otra familia no se ve', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue({
      id: 'pg-1',
      estado: 'PAGADO',
      folio: 3,
      tenant: { nombre: 'Colegio' },
      lineas: [
        { cargo: { alumnoId: 'al-ajeno', descripcion: 'x', alumno: { persona: { nombre: 'X' } } } },
      ],
    });
    await expect(svc.recibo('t1', tutor, 'pg-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('el tope del recargo se valida contra el estado final (cambiar solo el modo no lo burla)', async () => {
    const { prisma, svc } = armar();
    prisma.configCobroColegio.upsert.mockResolvedValue({
      ...config,
      recargoModo: 'FIJO',
      recargoValor: 50_000,
    });
    await expect(
      svc.guardarConfig('t1', admin, { recargoModo: 'PORCENTAJE' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('con beca del 100 % el cargo nace condonado, no pendiente para siempre', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-1' }]);
    prisma.beca.findMany.mockResolvedValue([
      {
        id: 'b-1',
        alumnoId: 'al-1',
        tipo: 'PORCENTAJE',
        valor: 10_000,
        tipos: ['COLEGIATURA'],
        desde: new Date('2026-08-01'),
        hasta: null,
      },
    ]);
    await svc.generarCargos('t1', admin, {
      conceptoId: 'co-1',
      periodos: [{ periodo: '2026-09', venceEn: '2026-09-10' }],
    });
    expect(prisma.cargoFamilia.createMany.mock.calls[0][0].data[0]).toMatchObject({
      estado: 'CONDONADO',
      descuentoCentavos: 450_000,
      cicloId: 'ci-1',
    });
  });

  it('una fecha sin hora vence al terminar ese día en Puebla', () => {
    // 10 de septiembre 23:59:59 en México = 11 de septiembre 05:59:59 UTC.
    expect(venceAlTerminarElDia('2026-09-10').toISOString()).toBe('2026-09-11T05:59:59.000Z');
  });

  it('caja vuelve a leer los cargos bajo el candado del plantel', async () => {
    const { prisma, tx, svc } = armar();
    prisma.cargoFamilia.findMany.mockResolvedValue([pendiente()]);
    await svc.registrarPagoCaja('t1', admin, { cargoIds: ['c-1'], medio: 'EFECTIVO' }, AHORA);
    expect(tx.$executeRaw).toHaveBeenCalled();
    // La búsqueda de pagos abiertos va por plantel e ignora los vencidos.
    const where = prisma.pagoColegio.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: 't1', estado: 'PENDIENTE' });
    expect(where.OR[0]).toEqual({ expiraEn: { gt: AHORA } });
  });

  it('un pago que llega sin cargos (alumno borrado) queda para devolución', async () => {
    const { tx, svc } = armar();
    tx.pagoColegioLinea.findMany.mockResolvedValue([]);
    const r = await svc.saldar(tx, 'pg-1', 't1', AHORA);
    expect(r.requiereDevolucion).toBe(true);
  });
});
