/**
 * El ciclo de un pase de visitante, como lo ve el mostrador.
 *
 * Lo que se fija: que la pantalla nunca ofrezca cancelar o dar por usado un
 * pase que ya está muerto, aunque la fila tenga veinte minutos de antigüedad,
 * y que el CSV exportado no lleve llaves ni fórmulas.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  campoCsv,
  contarPases,
  csvDePases,
  estadoDelPase,
  filtrarPases,
  hastaPorDuracion,
  minutosRestantes,
  quedan,
} from './pases';

const AHORA = new Date('2026-11-22T10:00:00-06:00');
const base = {
  estado: 'ACTIVA' as const,
  desde: '2026-11-22T09:00:00-06:00',
  hasta: '2026-11-22T12:00:00-06:00',
  hctTempAuthId: 'p1',
  nombre: 'José Ruiz',
  telefono: '222 123 4567',
  aperturas: 4,
};

test('estado del pase contra el reloj de ahora', () => {
  assert.equal(estadoDelPase(base, AHORA), 'VIGENTE');
  assert.equal(estadoDelPase({ ...base, desde: '2026-11-22T11:00:00-06:00' }, AHORA), 'POR_EMPEZAR');
  assert.equal(estadoDelPase({ ...base, estado: 'PROGRAMADA', hctTempAuthId: null }, AHORA), 'SIN_CODIGO');
  assert.equal(estadoDelPase({ ...base, hasta: '2026-11-22T09:30:00-06:00' }, AHORA), 'VENCIDA');
  // Vencida le gana a «sin código»: ya no tiene sentido pedir el código.
  assert.equal(
    estadoDelPase({ ...base, estado: 'PROGRAMADA', hctTempAuthId: null, hasta: '2026-11-22T09:30:00-06:00' }, AHORA),
    'VENCIDA',
  );
  assert.equal(estadoDelPase({ ...base, estado: 'CONSUMIDA' }, AHORA), 'USADA');
  assert.equal(estadoDelPase({ ...base, estado: 'CANCELADA' }, AHORA), 'CANCELADA');
  assert.equal(estadoDelPase({ ...base, estado: 'EXPIRADA' }, AHORA), 'VENCIDA');
});

test('minutos restantes y su texto', () => {
  assert.equal(minutosRestantes(base, AHORA), 120);
  assert.equal(minutosRestantes({ ...base, hasta: '2026-11-22T09:00:00-06:00' }, AHORA), null);
  assert.equal(minutosRestantes({ ...base, hasta: 'basura' }, AHORA), null);
  assert.equal(quedan(25), 'quedan 25 min');
  assert.equal(quedan(120), 'quedan 2 h');
  assert.equal(quedan(190), 'quedan 3 h 10 min');
});

test('vistas, búsqueda sin acentos y por teléfono', () => {
  const lista = [
    { ...base, id: 'a' },
    { ...base, id: 'b', nombre: 'Ana Pérez', telefono: null, estado: 'CANCELADA' as const },
    { ...base, id: 'c', nombre: 'Gas LP', telefono: '555 000 1111', estado: 'PROGRAMADA' as const, hctTempAuthId: null },
  ];
  assert.deepEqual(filtrarPases(lista, { vista: 'abiertas', q: '' }, AHORA).map((v) => v.id), ['a', 'c']);
  assert.deepEqual(filtrarPases(lista, { vista: 'cerradas', q: '' }, AHORA).map((v) => v.id), ['b']);
  assert.deepEqual(filtrarPases(lista, { vista: 'sin-codigo', q: '' }, AHORA).map((v) => v.id), ['c']);
  assert.deepEqual(filtrarPases(lista, { vista: 'todas', q: 'jose' }, AHORA).map((v) => v.id), ['a']);
  assert.deepEqual(filtrarPases(lista, { vista: 'todas', q: '4567' }, AHORA).map((v) => v.id), ['a']);
  const c = contarPases(lista, AHORA);
  assert.equal(c.abiertas, 2);
  assert.equal(c.vigentes, 1);
  assert.equal(c['sin-codigo'], 1);
  assert.equal(c.cerradas, 1);
  assert.equal(c.vencenPronto, 0);
  assert.equal(c['por-vencer'], 0);
});

test('«Vencen pronto» filtra lo mismo que cuenta la cifra de arriba', () => {
  const lista = [
    { ...base, id: 'a' }, // le quedan 120 min: no
    { ...base, id: 'b', hasta: '2026-11-22T10:40:00-06:00' }, // 40 min: sí
    { ...base, id: 'c', hasta: '2026-11-22T11:00:00-06:00' }, // 60 min justos: sí
    { ...base, id: 'd', hasta: '2026-11-22T09:30:00-06:00' }, // ya venció: no
    { ...base, id: 'e', estado: 'PROGRAMADA' as const, hctTempAuthId: null, hasta: '2026-11-22T10:20:00-06:00' }, // sin código: no
  ];
  const c = contarPases(lista, AHORA);
  assert.equal(c.vencenPronto, 2);
  assert.equal(c['por-vencer'], 2);
  assert.deepEqual(filtrarPases(lista, { vista: 'por-vencer', q: '' }, AHORA).map((v) => v.id), ['b', 'c']);
  assert.deepEqual(filtrarPases(lista, { vista: 'vigentes', q: '' }, AHORA).map((v) => v.id), ['a', 'b', 'c']);
});

test('duraciones rápidas', () => {
  const d = new Date(2026, 10, 22, 10, 0);
  assert.equal(hastaPorDuracion(d, '1h').getHours(), 11);
  assert.equal(hastaPorDuracion(d, '4h').getHours(), 14);
  const dia = hastaPorDuracion(d, 'dia');
  assert.equal(dia.getHours(), 23);
  assert.equal(dia.getMinutes(), 59);
  const tarde = new Date(2026, 10, 22, 23, 45);
  assert.ok(hastaPorDuracion(tarde, 'dia').getTime() > tarde.getTime() + 30 * 60_000);
});

test('CSV sin fórmulas, con comillas y sin llaves', () => {
  assert.equal(campoCsv('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(campoCsv('+52 222'), "'+52 222");
  assert.equal(campoCsv('Ruiz, José'), '"Ruiz, José"');
  assert.equal(campoCsv(null), '');
  const csv = csvDePases([{ ...base, respaldoPin: '9999' } as never], (iso) => iso.slice(0, 10), AHORA);
  assert.ok(csv.startsWith('﻿Visitante,'));
  assert.ok(csv.includes('Puede pasar'));
  assert.ok(!csv.includes('9999'));
});
