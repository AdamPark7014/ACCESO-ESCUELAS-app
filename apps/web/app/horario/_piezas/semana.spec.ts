import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { BloqueDelHorario } from '../../../lib/api';
import { delDia, diasVisibles, hoyDelColegio, rango } from './semana';

const b = (id: string, dia: number, inicio: string): BloqueDelHorario => ({
  id, dia, inicio, fin: '09:00', aula: '', curso: { id: 'c', nombre: 'Español' }, grupo: { id: 'g', nombre: '1-A' }, docentes: [],
});

describe('horario en pantalla', () => {
  it('fin de semana solo si hay clases', () => {
    assert.deepEqual(diasVisibles([b('1', 1, '08:00')]), [1, 2, 3, 4, 5]);
    assert.deepEqual(diasVisibles([b('1', 6, '08:00')]), [1, 2, 3, 4, 5, 6]);
  });
  it('las clases del día van en orden de hora', () => {
    assert.deepEqual(delDia([b('t', 1, '10:00'), b('m', 1, '07:00'), b('x', 2, '06:00')], 1).map((x) => x.id), ['m', 't']);
  });
  it('hoy es el día del colegio, no el del aparato', () => {
    // 3 de diciembre 02:00 UTC = 2 de diciembre 20:00 en Ciudad de México (miércoles).
    assert.deepEqual(hoyDelColegio('America/Mexico_City', new Date('2026-12-03T02:00:00Z')), { fecha: '2026-12-02', dia: 3 });
  });
  it('rango legible', () => {
    assert.equal(rango({ inicio: '08:00', fin: '08:50' }), '8:00 a 8:50');
  });
});
