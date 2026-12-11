/**
 * Lo que se le dice a la familia de cada hijo en «Hoy», comprobado.
 *
 * Lo que se fija: la hora va en el titular con su verbo, la pastilla solo
 * matiza (nunca repite «Entró»), jamás se afirma que sigue en la escuela, y
 * «Avisar que no va» solo aparece si todavía no ha entrado y es día de clases.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { EstadoDelDia } from './dia-escolar';
import { diasSinEntradaTexto, presentarDia } from './presentar-dia';

const sinPaso = (horario: { esperado: boolean; limite: string; ventana: string } | null, finDeSemana = false): EstadoDelDia => ({
  tipo: 'sin-paso',
  finDeSemana,
  horario,
});

test('entró a tiempo: la hora va en el titular y la pastilla dice «A tiempo»', () => {
  const p = presentarDia({ tipo: 'dentro', entrada: '8:05 a.m.', entradaAMano: false, retardo: 'puntual' });
  assert.equal(p.titular, 'Entró 8:05 a.m.');
  assert.equal(p.tonoTitular, 'permitido');
  assert.deepEqual(p.pastilla, { texto: 'A tiempo', tono: 'permitido' });
  assert.equal(p.puedeAvisarAusencia, false);
});

test('entró con retardo: ámbar y la pastilla lo dice', () => {
  const p = presentarDia({ tipo: 'dentro', entrada: '8:50 a.m.', entradaAMano: false, retardo: 'retardo' });
  assert.equal(p.tonoTitular, 'retardo');
  assert.deepEqual(p.pastilla, { texto: 'Con retardo', tono: 'retardo' });
});

test('entrada sin juzgar: no se dice «a tiempo» porque nadie lo ha comprobado', () => {
  const p = presentarDia({ tipo: 'dentro', entrada: '8:05 a.m.', entradaAMano: false, retardo: 'sin-juzgar' });
  assert.equal(p.pastilla, null);
  assert.equal(p.tonoTitular, 'neutro');
});

test('entrada tecleada por el colegio: consta, pero no se inventa la hora ni se juzga', () => {
  const p = presentarDia({ tipo: 'dentro', entrada: null, entradaAMano: true, retardo: 'sin-juzgar' });
  assert.equal(p.titular, 'Ya entró');
  assert.equal(p.detalle, 'El colegio la registró a mano');
  assert.equal(p.pastilla, null);
});

test('salió: la hora de salida manda y la entrada queda como apoyo', () => {
  const p = presentarDia({ tipo: 'salio', entrada: '8:05 a.m.', entradaAMano: false, salida: '1:20 p.m.', retardo: 'puntual' });
  assert.equal(p.titular, 'Salió 1:20 p.m.');
  assert.equal(p.detalle, 'Entró 8:05 a.m.');
  assert.deepEqual(p.pastilla, { texto: 'Entró a tiempo', tono: 'permitido' });
});

test('solo consta la salida: se dice sin inventar una entrada', () => {
  const p = presentarDia({ tipo: 'salio', entrada: null, entradaAMano: false, salida: '1:20 p.m.', retardo: 'sin-juzgar' });
  assert.equal(p.titular, 'Salió 1:20 p.m.');
  assert.equal(p.detalle, 'No consta su entrada de hoy');
  assert.equal(p.tonoTitular, 'neutro');
  assert.equal(p.pastilla, null);
});

test('paso sin dirección: se dice que cruzó, no hacia dónde', () => {
  const p = presentarDia({ tipo: 'paso-sin-sentido', cuando: '8:10 a.m.' });
  assert.equal(p.titular, 'Cruzó la puerta 8:10 a.m.');
  assert.equal(p.detalle, 'No sabemos si entró o salió');
  assert.equal(presentarDia({ tipo: 'paso-sin-sentido', cuando: null }).titular, 'Cruzó la puerta');
});

test('aún es pronto: no es una alarma y se puede avisar que no va', () => {
  const p = presentarDia(sinPaso({ esperado: false, limite: '8:45 a.m.', ventana: '8:15 a.m. a 8:45 a.m.' }));
  assert.equal(p.titular, 'Aún no entra');
  assert.equal(p.detalle, 'Su entrada cierra a las 8:45 a.m.');
  assert.equal(p.pastilla, null);
  assert.equal(p.puedeAvisarAusencia, true);
});

test('ya cerró la entrada y no ha cruzado: ámbar, pastilla y se puede avisar', () => {
  const p = presentarDia(sinPaso({ esperado: true, limite: '8:45 a.m.', ventana: '8:15 a.m. a 8:45 a.m.' }));
  assert.equal(p.titular, 'Sin entrada todavía');
  assert.equal(p.tonoTitular, 'aviso');
  assert.equal(p.detalle, 'Su entrada cerró a las 8:45 a.m.');
  assert.deepEqual(p.pastilla, { texto: 'Pasó la hora', tono: 'denegado' });
  assert.equal(p.puedeAvisarAusencia, true);
});

test('sin jornada no se nombra ninguna hora', () => {
  const p = presentarDia(sinPaso(null));
  assert.equal(p.titular, 'Aún no entra');
  assert.equal(p.detalle, null);
});

test('fin de semana: nadie espera entradas y no hay a quién avisar', () => {
  const p = presentarDia(sinPaso({ esperado: false, limite: '8:45 a.m.', ventana: '' }, true));
  assert.equal(p.titular, 'Fin de semana');
  assert.equal(p.puedeAvisarAusencia, false);
  assert.equal(p.pastilla, null);
});

test('los días sin entrada: solo se dicen si hay, con su plural', () => {
  assert.equal(diasSinEntradaTexto(0), null);
  assert.equal(diasSinEntradaTexto(null), null);
  assert.equal(diasSinEntradaTexto(undefined), null);
  assert.equal(diasSinEntradaTexto(1), '1 día sin entrada este periodo');
  assert.equal(diasSinEntradaTexto(6), '6 días sin entrada este periodo');
});
