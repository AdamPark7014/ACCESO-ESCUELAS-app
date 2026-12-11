import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calendarioDeNivel, calendariosDeNiveles } from './calendarios';
import { NIVELES_ESCOLARES } from './enums';

describe('calendarios', () => {
  it('universidad va en su propio calendario; de preescolar a prepa, el ciclo SEP', () => {
    for (const n of NIVELES_ESCOLARES) {
      assert.equal(calendarioDeNivel(n), n === 'UNIVERSIDAD' ? 'SUPERIOR' : 'ESCOLAR_SEP');
    }
  });
  it('un colegio solo de básica tiene un calendario; con universidad, dos', () => {
    assert.deepEqual(calendariosDeNiveles(['PRIMARIA', 'SECUNDARIA']), ['ESCOLAR_SEP']);
    assert.deepEqual(calendariosDeNiveles(['UNIVERSIDAD', 'PREPARATORIA']), ['ESCOLAR_SEP', 'SUPERIOR']);
    assert.deepEqual(calendariosDeNiveles(['UNIVERSIDAD']), ['SUPERIOR']);
  });
});
