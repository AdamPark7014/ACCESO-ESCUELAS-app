import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { horaSinCero, rangoDeHoras } from './horas';

describe('horas', () => {
  it('sin cero inicial, en 24 h', () => {
    assert.equal(horaSinCero('08:05'), '8:05');
    assert.equal(horaSinCero('00:30'), '0:30');
    assert.equal(horaSinCero('13:00'), '13:00');
  });
  it('un rango se escribe con raya: «8:00–9:30»', () => {
    assert.equal(rangoDeHoras('08:00', '09:30'), '8:00–9:30');
    assert.equal(rangoDeHoras('12:00', '13:30'), '12:00–13:30');
  });
});
