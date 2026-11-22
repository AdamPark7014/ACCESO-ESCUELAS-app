import test from 'node:test';
import assert from 'node:assert/strict';
import { aCsv, celdaCsv, nombreDeArchivo } from './csv';

test('empieza con BOM para que Excel lea los acentos', () => {
  const t = aCsv([{ titulo: 'Alumno', valor: (f: { n: string }) => f.n }], [{ n: 'Martínez' }]);
  assert.equal(t.charCodeAt(0), 0xfeff);
  assert.equal(t.slice(1), 'Alumno\r\nMartínez\r\n');
});

test('entrecomilla comas, comillas y saltos de línea', () => {
  assert.equal(celdaCsv('Ruiz, Ana'), '"Ruiz, Ana"');
  assert.equal(celdaCsv('dijo "hola"'), '"dijo ""hola"""');
  assert.equal(celdaCsv('a\nb'), '"a\nb"');
});

test('neutraliza lo que Excel ejecutaría como fórmula', () => {
  assert.equal(celdaCsv('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(celdaCsv('+52 55'), "'+52 55");
  assert.equal(celdaCsv('@SUMA'), "'@SUMA");
  assert.equal(celdaCsv('-1'), "'-1");
});

test('un número de verdad no se neutraliza, aunque sea negativo', () => {
  assert.equal(celdaCsv(-3), '-3');
  assert.equal(celdaCsv(0), '0');
});

test('vacíos y booleanos se escriben como los leería una persona', () => {
  assert.equal(celdaCsv(null), '');
  assert.equal(celdaCsv(undefined), '');
  assert.equal(celdaCsv(true), 'Sí');
  assert.equal(celdaCsv(false), 'No');
});

test('un padrón sin filas sigue llevando sus encabezados', () => {
  const t = aCsv([{ titulo: 'Alumno', valor: () => '' }, { titulo: 'Grupo', valor: () => '' }], []);
  assert.equal(t.slice(1), 'Alumno,Grupo\r\n');
});

test('el nombre del archivo va sin acentos ni espacios', () => {
  assert.equal(nombreDeArchivo('Padrón', '3o Primaria B', '2026-11-20'), 'padron-3o-primaria-b-2026-11-20.csv');
  assert.equal(nombreDeArchivo('Inasistencia', null, ''), 'inasistencia.csv');
  assert.equal(nombreDeArchivo('', '  '), 'exportacion.csv');
});
