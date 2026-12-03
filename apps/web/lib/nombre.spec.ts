import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nombreDePila } from './nombre';

describe('nombreDePila', () => {
  it('se salta el título', () => {
    assert.equal(nombreDePila('Ing. Pablo Arriaga Méndez'), 'Pablo');
    assert.equal(nombreDePila('Dra. Elena Villaseñor Ríos'), 'Elena');
    assert.equal(nombreDePila('C.P. Gilberto Núñez'), 'Gilberto');
  });
  it('sin título, la primera palabra', () => {
    assert.equal(nombreDePila('María José López'), 'María');
  });
  it('vacío da vacío', () => {
    assert.equal(nombreDePila(''), '');
    assert.equal(nombreDePila(undefined), '');
  });
});
