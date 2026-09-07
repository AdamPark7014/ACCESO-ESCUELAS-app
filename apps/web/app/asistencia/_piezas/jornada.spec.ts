/**
 * Recorrer días y ofrecer botones, comprobado.
 *
 * `diasDelRango` es la aritmética de calendario de la reclasificación: cada
 * día que devuelve es una petición al servidor sobre los marcajes de ese día.
 * Saltarse uno deja marcajes sin reclasificar y nadie se entera; repetir uno
 * los reclasifica dos veces. Por eso las pruebas van por las costuras del
 * calendario —febrero, el bisiesto, el cambio de mes, el cambio de año— y por
 * el tope, que corta en silencio.
 *
 * Los permisos son espejo de los `@Roles(...)` del servidor. No son la
 * autoridad —el guard lo es— pero un botón que se ofrece y rebota con 403 es
 * un error que el usuario se come sin explicación.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { Rol } from '../../../lib/api';

import { diasDelRango, puedeConfigurarJornada, puedeVerResumenDeJornada } from './jornada';

const TODOS_LOS_ROLES: Rol[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
];

/* ══════════════════════════════════════════════════════════════════════════
   Los días de un rango
   ══════════════════════════════════════════════════════════════════════════ */

test('un rango de un solo día devuelve ese día, no una lista vacía', () => {
  assert.deepEqual(diasDelRango('2026-09-30', '2026-09-30', 100), ['2026-09-30']);
});

test('un rango al revés no recorre nada, en vez de girar el calendario', () => {
  assert.deepEqual(diasDelRango('2026-09-30', '2026-09-01', 100), []);
});

test('febrero de veintiocho días no inventa un 29', () => {
  assert.deepEqual(diasDelRango('2026-02-26', '2026-03-02', 100), [
    '2026-02-26',
    '2026-02-27',
    '2026-02-28',
    '2026-03-01',
    '2026-03-02',
  ]);
});

test('en un año bisiesto el 29 de febrero sí se recorre', () => {
  assert.deepEqual(diasDelRango('2028-02-27', '2028-03-01', 100), [
    '2028-02-27',
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
  ]);
});

test('un mes de treinta y un días llega hasta el 31', () => {
  assert.deepEqual(diasDelRango('2026-01-30', '2026-02-01', 100), [
    '2026-01-30',
    '2026-01-31',
    '2026-02-01',
  ]);
});

test('un mes de treinta días no fabrica un 31', () => {
  assert.deepEqual(diasDelRango('2026-04-29', '2026-05-01', 100), [
    '2026-04-29',
    '2026-04-30',
    '2026-05-01',
  ]);
});

test('el cambio de año no reinicia ni se salta la nochevieja', () => {
  assert.deepEqual(diasDelRango('2026-12-30', '2027-01-02', 100), [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ]);
});

test('el cambio de horario de verano ni salta ni repite un día', () => {
  // Es el fallo del que avisa el comentario del archivo: sumar 86.400.000 ms a
  // una fecha suelta interpretada en la zona del navegador pierde un día en
  // marzo y lo repite en noviembre.
  const marzo = diasDelRango('2026-03-06', '2026-03-10', 100);
  assert.deepEqual(marzo, ['2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
  const noviembre = diasDelRango('2026-10-30', '2026-11-03', 100);
  assert.equal(noviembre.length, 5);
  assert.equal(new Set(noviembre).size, 5, 'ningún día repetido');
});

test('un trimestre entero sale con todos sus días y ninguno dos veces', () => {
  // 92 días es el tope de la reclasificación (`MAX_DIAS_RECLASIFICACION`).
  const dias = diasDelRango('2026-09-01', '2026-11-30', 200);
  assert.equal(dias.length, 91);
  assert.equal(new Set(dias).size, 91);
  assert.equal(dias[0], '2026-09-01');
  assert.equal(dias.at(-1), '2026-11-30');
  const ordenados = [...dias].sort();
  assert.deepEqual(dias, ordenados, 'los días salen en orden');
});

test('el tope corta el rango en silencio: quien llama tiene que comprobarlo', () => {
  // No lanza ni avisa. Si la pantalla no compara la longitud contra el rango
  // pedido, reclasifica media semana creyendo que hizo el mes.
  const dias = diasDelRango('2026-09-01', '2026-09-30', 3);
  assert.deepEqual(dias, ['2026-09-01', '2026-09-02', '2026-09-03']);
});

test('un tope de cero no recorre ningún día', () => {
  assert.deepEqual(diasDelRango('2026-09-01', '2026-09-30', 0), []);
});

/* ══════════════════════════════════════════════════════════════════════════
   Quién ve qué botón
   ══════════════════════════════════════════════════════════════════════════ */

test('solo dirección puede mover la jornada del colegio', () => {
  const pueden = TODOS_LOS_ROLES.filter(puedeConfigurarJornada);
  assert.deepEqual(pueden, ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR']);
});

test('un docente no puede cambiar la hora a la que empieza a haber retardo', () => {
  assert.equal(puedeConfigurarJornada('DOCENTE'), false);
  assert.equal(puedeConfigurarJornada('TUTOR'), false);
  assert.equal(puedeConfigurarJornada('OPERADOR'), false);
  assert.equal(puedeConfigurarJornada('RECEPCION'), false);
});

test('el recuento del día lo ve también la caseta, pero no el docente ni el tutor', () => {
  const pueden = TODOS_LOS_ROLES.filter(puedeVerResumenDeJornada);
  assert.deepEqual(pueden, ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION']);
  assert.equal(puedeVerResumenDeJornada('DOCENTE'), false, 'son marcajes del plantel entero');
  assert.equal(puedeVerResumenDeJornada('TUTOR'), false);
});

test('mientras no se sabe qué rol es, no se ofrece ningún botón', () => {
  // El rol llega `undefined` en el primer render, antes de que responda la
  // sesión. Enseñar el botón y quitarlo es peor que no enseñarlo.
  assert.equal(puedeConfigurarJornada(undefined), false);
  assert.equal(puedeVerResumenDeJornada(undefined), false);
});
