import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calendarioDelPlan,
  cargosQueTocan,
  descripcionDelCargo,
  descuentoProntoPago,
  ejemploFamilia,
  planBase,
  validarPlan,
} from './plan-cobro';

const PRIMARIA = { ...planBase(9), inscripcionCentavos: 350_000, colegiaturaCentavos: 420_000 };

test('plan de cobro · el plan base no genera nada: la escuela pone sus precios', () => {
  assert.deepEqual(calendarioDelPlan(planBase(8), '2026-08-24'), []);
});

test('plan de cobro · 10 colegiaturas de septiembre a junio más la inscripción el día que empieza el ciclo', () => {
  const cal = calendarioDelPlan(PRIMARIA, '2026-08-24');
  assert.equal(cal.length, 11);
  assert.deepEqual(cal[0], { tipo: 'INSCRIPCION', periodo: '', vence: '2026-08-24', montoCentavos: 350_000, numero: 0 });
  assert.deepEqual(
    cal.slice(1).map((c) => [c.periodo, c.vence, c.numero]),
    [
      ['2026-09', '2026-09-10', 1],
      ['2026-10', '2026-10-10', 2],
      ['2026-11', '2026-11-10', 3],
      ['2026-12', '2026-12-10', 4],
      ['2027-01', '2027-01-10', 5],
      ['2027-02', '2027-02-10', 6],
      ['2027-03', '2027-03-10', 7],
      ['2027-04', '2027-04-10', 8],
      ['2027-05', '2027-05-10', 9],
      ['2027-06', '2027-06-10', 10],
    ],
  );
  assert.equal(
    cal.reduce((s, c) => s + c.montoCentavos, 0),
    350_000 + 10 * 420_000,
  );
});

test('plan de cobro · 12 colegiaturas cruzan el año y un mes de inicio anterior al ciclo cae en el año que entra', () => {
  const cal = calendarioDelPlan({ ...PRIMARIA, colegiaturas: 12, mesInicio: 1, inscripcionCentavos: 0 }, '2026-08-24');
  assert.deepEqual(
    cal.map((c) => c.periodo),
    ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'],
  );
});

test('plan de cobro · quien entra a medio ciclo paga la inscripción y las colegiaturas desde el mes en curso', () => {
  const cal = calendarioDelPlan(PRIMARIA, '2026-08-24');
  assert.equal(cargosQueTocan(cal, '2026-07-01').length, 11);
  assert.deepEqual(
    cargosQueTocan(cal, '2027-01-15').map((c) => c.periodo),
    ['', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'],
  );
});

test('plan de cobro · nombres de los cargos', () => {
  const cal = calendarioDelPlan(PRIMARIA, '2026-08-24');
  assert.equal(descripcionDelCargo(cal[0]!, '2026-2027'), 'Inscripción 2026-2027');
  assert.equal(descripcionDelCargo(cal[1]!, '2026-2027'), 'Colegiatura septiembre 2026');
});

test('plan de cobro · pronto pago: solo con la anticipación pedida y nunca vencido', () => {
  const vence = new Date('2026-09-10T23:59:59-06:00');
  assert.equal(descuentoProntoPago(420_000, vence, new Date('2026-09-01T12:00:00-06:00'), 500, 5), 21_000);
  assert.equal(descuentoProntoPago(420_000, vence, new Date('2026-09-08T12:00:00-06:00'), 500, 5), 0);
  assert.equal(descuentoProntoPago(420_000, vence, new Date('2026-09-20T12:00:00-06:00'), 500, 5), 0);
  assert.equal(descuentoProntoPago(0, vence, new Date('2026-09-01T12:00:00-06:00'), 500, 5), 0);
  assert.equal(descuentoProntoPago(420_000, vence, new Date('2026-09-01T12:00:00-06:00'), 0, 5), 0);
});

test('plan de cobro · el ejemplo de una familia con 2 hijos', () => {
  assert.deepEqual(ejemploFamilia({ ...PRIMARIA, prontoPagoBps: 500, prontoPagoDias: 5 }, 2), {
    hijos: 2,
    inscripcionCentavos: 700_000,
    colegiaturaMensualCentavos: 840_000,
    colegiaturas: 10,
    totalCicloCentavos: 700_000 + 8_400_000,
    ahorroProntoPagoCentavos: 21_000 * 2 * 10,
  });
});

test('plan de cobro · valida lo que manda la pantalla con mensajes de la escuela', () => {
  const base = planBase(9);
  const r13 = validarPlan({ colegiaturas: 13 }, base);
  assert.equal(r13.ok, false);
  assert.match((r13 as { error: string }).error, /1 a 12/);
  for (const malo of [
    { diaVencimiento: 31 },
    { inscripcionCentavos: -1 },
    { recargoModo: 'RARO' },
    { prontoPagoBps: 500 },
    { inscripcionVence: '2026-13-01' },
  ]) {
    assert.equal(validarPlan(malo, base).ok, false, JSON.stringify(malo));
  }
  assert.deepEqual(
    validarPlan(
      {
        inscripcionCentavos: '350000',
        colegiaturaCentavos: 420000,
        recargoModo: 'NINGUNO',
        recargoValor: 999,
        inscripcionVence: '2026-08-15',
      },
      base,
    ),
    {
      ok: true,
      valor: { ...base, inscripcionCentavos: 350_000, colegiaturaCentavos: 420_000, recargoValor: 0, inscripcionVence: '2026-08-15' },
    },
  );
});
