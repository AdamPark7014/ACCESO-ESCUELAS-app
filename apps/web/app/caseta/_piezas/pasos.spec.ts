/**
 * La caseta, sin pantalla: filtro, frescura del sondeo y atajos.
 *
 * Lo que se fija: que «No pasaron» enseñe exactamente los rechazos, que una
 * pantalla sin respuesta en 30 s se declare congelada (nunca «al día»), y que
 * escribir un nombre con R o F no dispare atajos.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { atajoDe, coincideFiltro, frescura, resumenDePasos } from './pasos';

const entra = { exitoso: true, puerta: { sentido: 'ENTRADA' } };
const sale = { exitoso: true, puerta: { sentido: 'SALIDA' } };
const negado = { exitoso: false, puerta: { sentido: 'ENTRADA' } };
const sinPuerta = { exitoso: true, puerta: null };

test('filtro por sentido y rechazos', () => {
  const lista = [entra, sale, negado, sinPuerta];
  assert.equal(lista.filter((p) => coincideFiltro(p, 'todos')).length, 4);
  assert.deepEqual(
    lista.filter((p) => coincideFiltro(p, 'entradas')),
    [entra],
  );
  assert.deepEqual(
    lista.filter((p) => coincideFiltro(p, 'salidas')),
    [sale],
  );
  assert.deepEqual(
    lista.filter((p) => coincideFiltro(p, 'no-pasaron')),
    [negado],
  );
  assert.deepEqual(resumenDePasos(lista), {
    entradas: 1,
    salidas: 1,
    denegados: 1,
    todos: 4,
  });
});

test('frescura del sondeo', () => {
  const base = {
    segundosDesdeUltima: 3,
    motivoPausa: null,
    enLinea: true,
  } as const;
  assert.equal(frescura(base), 'al-dia');
  assert.equal(frescura({ ...base, segundosDesdeUltima: 29 }), 'al-dia');
  assert.equal(frescura({ ...base, segundosDesdeUltima: 30 }), 'congelada');
  assert.equal(frescura({ ...base, segundosDesdeUltima: null }), 'cargando');
  assert.equal(frescura({ ...base, motivoPausa: 'error' }), 'congelada');
  assert.equal(frescura({ ...base, motivoPausa: 'pestaña-oculta' }), 'pausada');
  // Sin red le gana a todo: es lo primero que hay que saber.
  assert.equal(frescura({ ...base, enLinea: false, motivoPausa: 'error' }), 'sin-red');
});

test('atajos: nada mientras se escribe, salvo Esc', () => {
  assert.deepEqual(atajoDe({ key: '/' }, false), { accion: 'buscar' });
  assert.deepEqual(atajoDe({ key: 'r' }, false), { accion: 'refrescar' });
  assert.deepEqual(atajoDe({ key: 'R' }, false), { accion: 'refrescar' });
  assert.deepEqual(atajoDe({ key: 'f' }, false), {
    accion: 'pantalla-completa',
  });
  assert.deepEqual(atajoDe({ key: '4' }, false), {
    accion: 'filtro',
    filtro: 'no-pasaron',
  });
  assert.equal(atajoDe({ key: 'r' }, true), null);
  assert.equal(atajoDe({ key: '/' }, true), null);
  assert.deepEqual(atajoDe({ key: 'Escape' }, true), { accion: 'limpiar' });
  assert.equal(atajoDe({ key: 'r', ctrlKey: true }, false), null);
  assert.equal(atajoDe({ key: 'x' }, false), null);
});
