import test from 'node:test';
import assert from 'node:assert/strict';

import { agruparPorDia, claveDeAyer, etiquetaDeDia, marcaDeLista } from './dias';

// Mediodía en Ciudad de México (UTC-6, sin horario de verano desde 2022): ningún instante cambia de día por la zona.
const AHORA = new Date('2026-12-05T18:00:00Z'); // sábado 5 de diciembre, 12:00 en México

test('una lista se parte en bloques de un mismo día, en el día del colegio', () => {
  const g = agruparPorDia([
    { id: 'a', creadoEn: '2026-12-04T15:00:00Z' },
    { id: 'b', creadoEn: '2026-12-04T20:00:00Z' },
    // 02:00 UTC del 5 es todavía el 4 (20:00) en México.
    { id: 'c', creadoEn: '2026-12-05T02:00:00Z' },
    { id: 'd', creadoEn: '2026-12-05T16:00:00Z' },
  ]);
  assert.deepEqual(g.map((x) => [x.clave, x.mensajes.map((m) => m.id)]), [
    ['2026-12-04', ['a', 'b', 'c']],
    ['2026-12-05', ['d']],
  ]);
});

test('sin mensajes no hay bloques', () => {
  assert.deepEqual(agruparPorDia([]), []);
});

test('solo se juntan vecinos: un mensaje fuera de orden abre su propio bloque', () => {
  const g = agruparPorDia([
    { creadoEn: '2026-12-04T15:00:00Z' },
    { creadoEn: '2026-12-05T15:00:00Z' },
    { creadoEn: '2026-12-04T16:00:00Z' },
  ]);
  assert.equal(g.length, 3);
});

test('el separador dice Hoy y Ayer', () => {
  assert.equal(etiquetaDeDia('2026-12-05', AHORA), 'Hoy');
  assert.equal(etiquetaDeDia('2026-12-04', AHORA), 'Ayer');
});

test('un día del futuro se lee como Hoy (el reloj del teléfono adelantado)', () => {
  assert.equal(etiquetaDeDia('2026-12-09', AHORA), 'Hoy');
});

test('esta semana lleva el nombre del día, con mayúscula', () => {
  const e = etiquetaDeDia('2026-12-02', AHORA);
  assert.match(e, /^[A-ZÁÉÍÓÚ]/);
  assert.match(e.toLowerCase(), /miércoles/);
});

test('más viejo lleva la fecha, y el año solo si es de otro año', () => {
  const mismoAno = etiquetaDeDia('2026-10-05', AHORA);
  assert.match(mismoAno, /5 de octubre/);
  assert.doesNotMatch(mismoAno, /2026/);
  const otroAno = etiquetaDeDia('2025-10-05', AHORA);
  assert.match(otroAno, /5 de octubre de 2025/);
});

test('la marca de la lista: hora si es de hoy, Ayer, día de la semana, fecha', () => {
  const hoy = marcaDeLista('2026-12-05T16:30:00Z', AHORA);
  assert.match(hoy, /\d{1,2}:\d{2}/);
  assert.equal(marcaDeLista('2026-12-04T16:30:00Z', AHORA), 'Ayer');
  assert.match(marcaDeLista('2026-12-02T16:30:00Z', AHORA).toLowerCase(), /miércoles/);
  const vieja = marcaDeLista('2026-10-05T16:30:00Z', AHORA);
  assert.match(vieja, /2026/);
});

test('la clave de ayer', () => {
  assert.equal(claveDeAyer(AHORA), '2026-12-04');
});
