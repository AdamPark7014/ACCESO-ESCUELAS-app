import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aEntradaLocal, deEntradaLocal, faltanParaPublicar, fechaYHora24, horarioLegible, horaSinCero, rangoDeFechas } from './api-universidad';

describe('horarioLegible', () => {
  it('agrupa los días que comparten horas y quita el cero de la hora', () => {
    assert.equal(
      horarioLegible([
        { dia: 1, inicio: '08:00', fin: '09:30' },
        { dia: 3, inicio: '08:00', fin: '09:30' },
        { dia: 5, inicio: '10:00', fin: '11:00' },
      ]),
      'Lun y Mié 8:00–9:30 · Vie 10:00–11:00',
    );
  });
  it('tres días en la misma hora: coma y «y»', () => {
    assert.equal(
      horarioLegible([3, 1, 5].map((dia) => ({ dia, inicio: '12:00', fin: '13:00' }))),
      'Lun, Mié y Vie 12:00–13:00',
    );
  });
  it('sin bloques', () => {
    assert.equal(horarioLegible([]), 'Sin horario');
  });
});

describe('faltanParaPublicar', () => {
  it('pide NRC, horario, cupo máximo y créditos (lo mismo que la API)', () => {
    assert.deepEqual(faltanParaPublicar({ nrc: null, horario: [], cupoMax: null, creditos: null }), [
      'NRC',
      'horario',
      'cupo máximo',
      'créditos',
    ]);
    assert.deepEqual(
      faltanParaPublicar({ nrc: '1001', horario: [{ dia: 1, inicio: '08:00', fin: '09:00' }], cupoMax: 30, creditos: 0 }),
      [],
    );
  });
});

describe('fechas de datetime-local en hora de la Ciudad de México', () => {
  it('ida y vuelta sin correrse', () => {
    const iso = '2027-01-11T15:30:00.000Z';
    assert.equal(aEntradaLocal(iso), '2027-01-11T09:30');
    assert.equal(deEntradaLocal('2027-01-11T09:30'), iso);
  });
  it('vacío', () => {
    assert.equal(aEntradaLocal(null), '');
  });
});

describe('rangoDeFechas', () => {
  it('mismo mes: solo el primer día', () => {
    assert.equal(rangoDeFechas('2026-12-05T18:00:00.000Z', '2026-12-12T18:00:00.000Z'), '5–12 de diciembre de 2026');
  });
  it('meses distintos: las dos fechas completas', () => {
    assert.equal(
      rangoDeFechas('2026-11-28T18:00:00.000Z', '2027-01-12T18:00:00.000Z'),
      '28 de noviembre de 2026 al 12 de enero de 2027',
    );
  });
});

describe('horas de universidad en 24 h', () => {
  it('la cita sale en 24 h y hora del colegio, como los horarios', () => {
    // 19:05 UTC = 13:05 en la Ciudad de México.
    assert.equal(fechaYHora24('2026-12-05T19:05:00.000Z'), '5 dic 2026 · 13:05');
    assert.equal(fechaYHora24('2026-12-05T14:00:00.000Z'), '5 dic 2026 · 8:00');
  });
  it('horaSinCero', () => {
    assert.equal(horaSinCero('08:30'), '8:30');
    assert.equal(horaSinCero('10:00'), '10:00');
    assert.equal(horaSinCero('00:15'), '0:15');
  });
});
