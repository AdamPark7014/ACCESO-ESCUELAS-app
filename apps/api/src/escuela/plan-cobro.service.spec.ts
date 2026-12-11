import {
  cancelarCargosPorBaja,
  generarCargosDeInscripcion,
  PlanCobroService,
  reabrirCargosPorReingreso,
} from './plan-cobro.service';

const CICLO = { id: 'c26', nombre: '2026-2027', inicia: new Date('2026-08-24T12:00:00Z') };
const PLAN_PRIMARIA = {
  id: 'plan-pri',
  tenantId: 't1',
  cicloId: 'c26',
  nivel: 'PRIMARIA',
  inscripcionCentavos: 350_000,
  inscripcionVenceEn: null,
  colegiaturas: 10,
  colegiaturaCentavos: 420_000,
  diaVencimiento: 10,
  mesInicio: 9,
  recargoModo: 'NINGUNO',
  recargoValor: 0,
  recargoDiasGracia: 0,
  prontoPagoBps: 0,
  prontoPagoDias: 0,
  conceptoInscripcionId: 'k-ins',
  conceptoColegiaturaId: 'k-col',
};
const ANTES_DEL_CICLO = new Date('2026-08-01T17:00:00Z');

/** Un Prisma de mentira que guarda los cargos creados y respeta la llave única. */
function armar(alumnos: Array<{ id: string; nivel: string }>, planes: unknown[] = [PLAN_PRIMARIA]) {
  const cargos: Array<Record<string, unknown>> = [];
  const llave = (c: Record<string, unknown>) => `${c.alumnoId}|${c.conceptoId}|${c.cicloId}|${c.periodo}`;
  const tx: any = {
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue(CICLO), findMany: jest.fn().mockResolvedValue([CICLO]) },
    alumno: {
      findMany: jest.fn(async ({ where }: any) =>
        alumnos.filter((a) => !where.id?.in || where.id.in.includes(a.id)),
      ),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    planCobro: {
      findMany: jest.fn().mockResolvedValue(planes),
      findFirst: jest.fn(),
      update: jest.fn(),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    conceptoCobro: {
      findFirst: jest.fn(async ({ where }: any) => ({ id: where.id, montoCentavos: where.id === 'k-ins' ? 350_000 : 420_000, activo: true })),
      update: jest.fn(),
      create: jest.fn(),
    },
    beca: { findMany: jest.fn().mockResolvedValue([]) },
    cargoFamilia: {
      findMany: jest.fn(async ({ where }: any) =>
        cargos.filter((c) => where.alumnoId.in.includes(c.alumnoId) && where.conceptoId.in.includes(c.conceptoId)),
      ),
      createMany: jest.fn(async ({ data }: any) => {
        let count = 0;
        for (const d of data) {
          if (cargos.some((c) => llave(c) === llave(d))) continue;
          cargos.push(d);
          count++;
        }
        return { count };
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    grupoEscolar: { findMany: jest.fn().mockResolvedValue([{ nivel: 'PRIMARIA' }]) },
    configCobroColegio: { findUnique: jest.fn().mockResolvedValue(null) },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  tx.$transaction = jest.fn(async (fn: (t: unknown) => unknown) => fn(tx));
  return { tx, cargos };
}

describe('Plan de cobro · disparadores (bloque 4)', () => {
  it('inscribir genera la inscripción y las 10 colegiaturas con su vencimiento; repetirlo no duplica', async () => {
    const { tx, cargos } = armar([{ id: 'a1', nivel: 'PRIMARIA' }]);
    const r = await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO });
    expect(r).toMatchObject({ creados: 11, alumnos: 1, sinPlan: 0 });
    expect(r.porNivel).toEqual([{ nivel: 'PRIMARIA', alumnos: 1, cargos: 11, totalCentavos: 350_000 + 4_200_000 }]);
    expect(cargos[0]).toMatchObject({ conceptoId: 'k-ins', periodo: '', descripcion: 'Inscripción 2026-2027', planCobroId: 'plan-pri' });
    expect(cargos[1]).toMatchObject({ conceptoId: 'k-col', periodo: '2026-09', descripcion: 'Colegiatura septiembre 2026' });
    // Vence al terminar el día 10 en el colegio (UTC-6), no a medianoche UTC.
    expect((cargos[1]!.venceEn as Date).toISOString()).toBe('2026-09-11T05:59:59.000Z');
    expect(tx.$executeRaw).toHaveBeenCalled();

    const otra = await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO });
    expect(otra.creados).toBe(0);
    expect(cargos).toHaveLength(11);
  });

  it('con dos calendarios, cada ciclo vigente genera con sus propios alumnos y planes (docs/SPEC-CALENDARIOS.md)', async () => {
    const { tx } = armar([{ id: 'a1', nivel: 'PRIMARIA' }]);
    const SUP = { id: 's26', nombre: '2026-2027 · Universidad', inicia: new Date('2026-08-10T12:00:00Z') };
    tx.cicloEscolar.findMany.mockResolvedValue([CICLO, SUP]);
    await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO, simular: true });
    const ciclosDeAlumnos = tx.alumno.findMany.mock.calls.map((c: any) => c[0].where.grupo.cicloId);
    expect(ciclosDeAlumnos).toEqual(['c26', 's26']);
    const ciclosDePlanes = tx.planCobro.findMany.mock.calls.map((c: any) => c[0].where.cicloId);
    expect(ciclosDePlanes).toEqual(['c26', 's26']);
  });

  it('quien entra en enero no debe septiembre', async () => {
    const { tx, cargos } = armar([{ id: 'a1', nivel: 'PRIMARIA' }]);
    await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: new Date('2027-01-15T17:00:00Z') });
    expect(cargos.map((c) => c.periodo)).toEqual(['', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']);
  });

  it('la beca vigente descuenta al nacer y una del 100 % nace condonada', async () => {
    const { tx, cargos } = armar([{ id: 'a1', nivel: 'PRIMARIA' }]);
    tx.beca.findMany.mockResolvedValue([
      { id: 'b1', alumnoId: 'a1', tipo: 'PORCENTAJE', valor: 10_000, tipos: ['COLEGIATURA'], desde: new Date('2026-01-01'), hasta: null },
    ]);
    await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO });
    expect(cargos[0]).toMatchObject({ descuentoCentavos: 0, becaId: null });
    expect(cargos[1]).toMatchObject({ descuentoCentavos: 420_000, becaId: 'b1', estado: 'CONDONADO' });
  });

  it('un nivel sin plan con precio no genera nada y lo cuenta', async () => {
    const { tx, cargos } = armar([{ id: 'a1', nivel: 'SECUNDARIA' }]);
    const r = await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO });
    expect(r).toMatchObject({ creados: 0, sinPlan: 1 });
    expect(cargos).toHaveLength(0);
  });

  it('cambiar de nivel cancela lo futuro y pendiente del plan del otro nivel antes de generar', async () => {
    const PLAN_SEC = { ...PLAN_PRIMARIA, id: 'plan-sec', nivel: 'SECUNDARIA', conceptoInscripcionId: 'k-ins2', conceptoColegiaturaId: 'k-col2' };
    const { tx } = armar([{ id: 'a1', nivel: 'SECUNDARIA' }], [PLAN_PRIMARIA, PLAN_SEC]);
    await generarCargosDeInscripcion(tx, 't1', ['a1'], { ahora: ANTES_DEL_CICLO });
    const cancelar = tx.cargoFamilia.updateMany.mock.calls[0][0];
    expect(cancelar.where).toMatchObject({ alumnoId: { in: ['a1'] }, planCobroId: 'plan-pri', estado: 'PENDIENTE' });
    expect(cancelar.data).toEqual({ estado: 'CANCELADO', motivoCondonacion: 'Cambio de nivel' });
  });

  it('la vista previa no escribe ni toma el candado', async () => {
    const { tx, cargos } = armar([{ id: 'a1', nivel: 'PRIMARIA' }, { id: 'a2', nivel: 'PRIMARIA' }]);
    const r = await generarCargosDeInscripcion(tx, 't1', 'TODOS', { ahora: ANTES_DEL_CICLO, simular: true });
    expect(r).toMatchObject({ creados: 22, alumnos: 2 });
    expect(cargos).toHaveLength(0);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.cargoFamilia.updateMany).not.toHaveBeenCalled();
  });

  it('la baja cancela solo lo futuro sin pago en línea abierto; el reingreso reabre lo que la baja canceló', async () => {
    const { tx } = armar([]);
    const ahora = new Date('2026-11-20T17:00:00Z');
    await cancelarCargosPorBaja(tx, 't1', 'a1', ahora);
    const baja = tx.cargoFamilia.updateMany.mock.calls[0][0];
    expect(baja.where).toMatchObject({ tenantId: 't1', alumnoId: 'a1', estado: 'PENDIENTE', venceEn: { gt: ahora } });
    expect(baja.where.lineas.none.pago.estado).toBe('PENDIENTE');
    await reabrirCargosPorReingreso(tx, 't1', 'a1', ahora);
    const vuelta = tx.cargoFamilia.updateMany.mock.calls[1][0];
    expect(vuelta.where).toMatchObject({ estado: 'CANCELADO', motivoCondonacion: 'Baja del alumno', venceEn: { gt: ahora } });
    expect(vuelta.data).toEqual({ estado: 'PENDIENTE', motivoCondonacion: null });
  });
});

describe('PlanCobroService', () => {
  const admin = { id: 'u1', tenantId: 't1', rol: 'ADMIN' } as never;
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };

  it('los planes traen el calendario y el ejemplo de una familia con 2 hijos', async () => {
    const { tx } = armar([]);
    tx.alumno.groupBy.mockResolvedValue([{ nivel: 'PRIMARIA', _count: { _all: 60 } }]);
    const svc = new PlanCobroService(tx, bitacora as never);
    const r = await svc.planes('t1', admin);
    expect(tx.planCobro.createMany).toHaveBeenCalled();
    expect(r.ciclo).toEqual({ id: 'c26', nombre: '2026-2027', inicia: '2026-08-24' });
    const p = r.planes[0]!;
    expect(p.alumnosActivos).toBe(60);
    expect(p.calendario).toHaveLength(11);
    expect(p.ejemplo).toMatchObject({ hijos: 2, totalCicloCentavos: 700_000 + 8_400_000 });
  });

  it('guardar valida con mensajes de la escuela y el docente no entra', async () => {
    const { tx } = armar([]);
    tx.planCobro.findFirst.mockResolvedValue(PLAN_PRIMARIA);
    const svc = new PlanCobroService(tx, bitacora as never);
    await expect(svc.guardar('t1', admin, 'plan-pri', { colegiaturas: 14 })).rejects.toThrow('1 a 12');
    await expect(svc.planes('t1', { id: 'd', tenantId: 't1', rol: 'DOCENTE' } as never)).rejects.toThrow('administración');
    await svc.guardar('t1', admin, 'plan-pri', { colegiaturaCentavos: 450_000 });
    expect(tx.planCobro.update.mock.calls[0][0].data).toMatchObject({ colegiaturaCentavos: 450_000, colegiaturas: 10 });
  });
});
