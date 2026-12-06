import test from 'node:test';
import assert from 'node:assert/strict';

import { extractoDe } from '@escuela/dominio';
import { inicialesDe } from '../../../components/ui/iniciales';

// El extracto de cada fila de la lista lo arma el servidor con `extractoDe`; la pantalla solo lo pinta. Se prueba
// aquí el contrato que la lista da por hecho: una línea, con tope y puntos suspensivos.

test('el extracto es una sola línea, sin saltos ni espacios repetidos', () => {
  assert.equal(extractoDe('Hola,\n\n  buenas   tardes\t¿cómo está?'), 'Hola, buenas tardes ¿cómo está?');
});

test('el extracto tiene tope y termina en puntos suspensivos si lo pasa', () => {
  const largo = 'palabra '.repeat(40);
  const e = extractoDe(largo);
  assert.ok(e.length <= 90, `mide ${e.length}`);
  assert.ok(e.endsWith('…'));
  assert.equal(extractoDe('corto'), 'corto');
  assert.equal(extractoDe('a'.repeat(90)), 'a'.repeat(90));
});

test('las iniciales del avatar: nombre y primer apellido', () => {
  assert.equal(inicialesDe('Laura Pérez Gómez'), 'LP');
  assert.equal(inicialesDe('Carlos'), 'C');
  assert.equal(inicialesDe('  ana   lópez '), 'AL');
});

test('las iniciales ignoran la anotación entre paréntesis y no revientan con un nombre vacío', () => {
  assert.equal(inicialesDe('Carlos Ruiz (maestro)'), 'CR');
  assert.equal(inicialesDe(''), '?');
});

test('un nombre largo o con caracteres raros no cambia las dos letras', () => {
  assert.equal(inicialesDe('Ñandú Ángeles de la Cruz y Pacheco'), 'ÑÁ');
  assert.equal(inicialesDe('"Pepe" Toño'), 'PT');
});
