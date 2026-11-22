import test from 'node:test';
import assert from 'node:assert/strict';

import { rangoActivo, rangoDe, rangoInvalido } from './rangos';

test('hoy, 7 y 30 días incluyen hoy', () => {
  assert.deepEqual(rangoDe('hoy', '2026-11-22'), { desde: '2026-11-22', hasta: '2026-11-22' });
  assert.deepEqual(rangoDe('7d', '2026-11-22'), { desde: '2026-11-16', hasta: '2026-11-22' });
  assert.deepEqual(rangoDe('30d', '2026-11-22'), { desde: '2026-10-24', hasta: '2026-11-22' });
});

test('cruza meses y años sin perder un día', () => {
  assert.deepEqual(rangoDe('7d', '2026-03-02'), { desde: '2026-02-24', hasta: '2026-03-02' });
  assert.deepEqual(rangoDe('7d', '2027-01-03'), { desde: '2026-12-28', hasta: '2027-01-03' });
});

test('este mes empieza el día 1', () => {
  assert.deepEqual(rangoDe('mes', '2026-11-22'), { desde: '2026-11-01', hasta: '2026-11-22' });
});

test('reconoce el rango activo y no inventa uno', () => {
  assert.equal(rangoActivo('2026-11-16', '2026-11-22', '2026-11-22'), '7d');
  assert.equal(rangoActivo('2026-11-15', '2026-11-22', '2026-11-22'), null);
  assert.equal(rangoActivo('', '', '2026-11-22'), null);
});

test('desde después de hasta es inválido; vacíos no', () => {
  assert.equal(rangoInvalido('2026-11-23', '2026-11-22'), true);
  assert.equal(rangoInvalido('2026-11-22', '2026-11-22'), false);
  assert.equal(rangoInvalido('', '2026-11-22'), false);
});
