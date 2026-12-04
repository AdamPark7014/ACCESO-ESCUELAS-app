/**
 * La deuda de la portada sale de las COLEGIATURAS, no de la cuota de la plataforma.
 *
 * Auditoría 04-12-2026 (impacto 1): la portada leía `GET /cobranza/cargos` —la cuota de
 * $300— y le decía «No debes nada» a una familia con mensualidades vencidas.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargosDeColegiaturas, deudaPorHijo } from './cargos';

const estado = {
  hijos: [
    {
      alumnoId: 'a1',
      pendientes: [
        { id: 'c1', descripcion: 'Colegiatura noviembre', totalCentavos: 409_500, vencido: true },
        { id: 'c2', descripcion: 'Colegiatura diciembre', totalCentavos: 390_000, vencido: false },
      ],
    },
    { alumnoId: 'a2', pendientes: [] },
  ],
};

const hijos = [
  { id: 'a1', persona: { nombre: 'Valentina' } },
  { id: 'a2', persona: { nombre: 'Camila' } },
] as never;

test('las colegiaturas pendientes se vuelven cargos de deuda con su concepto y su estado', () => {
  const cargos = cargosDeColegiaturas(estado);
  assert.equal(cargos.length, 2);
  assert.deepEqual(cargos[0], { id: 'c1', alumnoId: 'a1', estado: 'VENCIDO', montoCentavos: 409_500, ciclo: { nombre: 'Colegiatura noviembre' } });
  assert.equal(cargos[1].estado, 'PENDIENTE');
});

test('con una mensualidad vencida, la familia NO está al corriente', () => {
  const d = deudaPorHijo(cargosDeColegiaturas(estado), hijos);
  assert.equal(d.totalCentavos, 799_500);
  assert.equal(d.porHijo.length, 1);
  assert.equal(d.porHijo[0].hijo, 'Valentina');
  assert.equal(d.porHijo[0].hayVencido, true);
  assert.equal(d.porHijo[0].visibles[0].ciclo, 'Colegiatura noviembre');
});

test('sin colegiaturas pendientes, no hay deuda', () => {
  const d = deudaPorHijo(cargosDeColegiaturas({ hijos: [{ alumnoId: 'a1', pendientes: [] }] }), hijos);
  assert.equal(d.totalCentavos, 0);
  assert.equal(d.porHijo.length, 0);
});
