import test from 'node:test';
import assert from 'node:assert/strict';

import type { ConteoDeAcuses } from '../../../lib/api-mensajes';
import {
  claseDeAdjunto,
  esNoLeido,
  estadoDeRecibido,
  etiquetaDeAcuse,
  etiquetaDeAdjunto,
  insigniaDeRecibido,
  opcionesDeFiltro,
  resumenDeConteos,
  resumenDeDestinos,
  segmentosDeAvance,
  textoDeAvance,
  textoDeEnterado,
  totalDePaginas,
} from './comunicados';

const conteos = (o: Partial<ConteoDeAcuses> = {}): ConteoDeAcuses =>
  ({ total: 100, sinLeer: 40, leidos: 60, enterados: 45, pendientesDeConfirmar: 15, ...o }) as ConteoDeAcuses;

test('el estado de un comunicado recibido', () => {
  assert.equal(estadoDeRecibido({ pideConfirmacion: false, leidoEn: null, enteradoEn: null }), 'SIN_LEER');
  assert.equal(estadoDeRecibido({ pideConfirmacion: true, leidoEn: null, enteradoEn: null }), 'SIN_LEER');
  assert.equal(estadoDeRecibido({ pideConfirmacion: true, leidoEn: '2026-12-05T10:00:00Z', enteradoEn: null }), 'PIDE_ENTERADO');
  assert.equal(estadoDeRecibido({ pideConfirmacion: false, leidoEn: '2026-12-05T10:00:00Z', enteradoEn: null }), 'LEIDO');
  assert.equal(
    estadoDeRecibido({ pideConfirmacion: true, leidoEn: '2026-12-05T10:00:00Z', enteradoEn: '2026-12-05T10:05:00Z' }),
    'ENTERADO',
  );
});

test('sin leer es no haberlo abierto ni confirmado', () => {
  assert.equal(esNoLeido({ leidoEn: null, enteradoEn: null }), true);
  assert.equal(esNoLeido({ leidoEn: '2026-12-05T10:00:00Z', enteradoEn: null }), false);
});

test('la insignia: «Pide enterado» mientras falte, «Enterado» al darlo, ninguna si no pedía', () => {
  assert.deepEqual(insigniaDeRecibido({ pideConfirmacion: true, enteradoEn: null }), { etiqueta: 'Pide enterado', tono: 'aviso' });
  assert.deepEqual(insigniaDeRecibido({ pideConfirmacion: true, enteradoEn: '2026-12-05T10:00:00Z' }), {
    etiqueta: 'Enterado',
    tono: 'exito',
  });
  assert.equal(insigniaDeRecibido({ pideConfirmacion: false, enteradoEn: null }), null);
});

test('«Enterado el …» lleva la fecha', () => {
  assert.match(textoDeEnterado('2026-12-05T21:40:00Z'), /^Enterado el .*2026/);
});

test('los destinos en una línea', () => {
  assert.equal(resumenDeDestinos([]), '');
  assert.equal(resumenDeDestinos(['  ', '']), '');
  assert.equal(resumenDeDestinos(['Primaria']), 'Primaria');
  assert.equal(resumenDeDestinos(['Primaria', 'Grupo 3.º A']), 'Primaria y Grupo 3.º A');
  assert.equal(resumenDeDestinos(['Primaria', 'Grupo 3.º A', 'Grupo 4.º B', 'Grupo 5.º C']), 'Primaria, Grupo 3.º A y 2 más');
  assert.equal(resumenDeDestinos(['A', 'B', 'C'], 3), 'A, B y C');
});

test('la barra de avance suma 100 y reparte enterados, leídos y sin leer', () => {
  assert.deepEqual(segmentosDeAvance(conteos()), { enterados: 45, soloLeidos: 15, sinLeer: 40 });
  assert.deepEqual(segmentosDeAvance({ total: 0, leidos: 0, enterados: 0 }), { enterados: 0, soloLeidos: 0, sinLeer: 100 });
  for (const [t, l, e] of [[3, 1, 0], [7, 5, 2], [9, 9, 9], [1, 1, 0], [13, 6, 4]]) {
    const s = segmentosDeAvance({ total: t, leidos: l, enterados: e });
    assert.equal(s.enterados + s.soloLeidos + s.sinLeer, 100, `${t}/${l}/${e}`);
    assert.ok(s.soloLeidos >= 0 && s.sinLeer >= 0);
  }
});

test('la línea de conteos, con o sin enterado', () => {
  assert.equal(resumenDeConteos(conteos(), true), '100 destinatarios · 60 leyeron · 45 enterados · 40 sin leer');
  assert.equal(resumenDeConteos(conteos(), false), '100 destinatarios · 60 leyeron · 40 sin leer');
  assert.equal(
    resumenDeConteos(conteos({ total: 1, leidos: 1, enterados: 1, sinLeer: 0 }), true),
    '1 destinatario · 1 leyó · 1 enterado · 0 sin leer',
  );
});

test('el texto de la barra para el lector de pantalla', () => {
  assert.equal(textoDeAvance({ total: 0, leidos: 0, enterados: 0 }, true), 'Sin destinatarios.');
  assert.match(textoDeAvance(conteos(), true), /45 de 100 confirmaron/);
  assert.equal(textoDeAvance(conteos(), false), '60 de 100 lo leyeron.');
});

test('los filtros de acuses: «Leídos» pasa a «Falta el enterado» cuando se pidió confirmar', () => {
  const con = opcionesDeFiltro(conteos(), true);
  assert.deepEqual(
    con.map((o) => [o.valor, o.cuantos]),
    [['TODOS', 100], ['SIN_LEER', 40], ['LEIDO', 15], ['ENTERADO', 45]],
  );
  assert.equal(con.find((o) => o.valor === 'LEIDO')?.etiqueta, 'Falta el enterado');
  const sin = opcionesDeFiltro(conteos({ enterados: 0 }), false);
  assert.deepEqual(sin.map((o) => o.valor), ['TODOS', 'SIN_LEER', 'LEIDO']);
  assert.equal(sin.find((o) => o.valor === 'LEIDO')?.etiqueta, 'Leídos');
});

test('la palabra del estado de un destinatario', () => {
  assert.equal(etiquetaDeAcuse('LEIDO', true), 'Leído, falta enterado');
  assert.notEqual(etiquetaDeAcuse('LEIDO', false), 'Leído, falta enterado');
  assert.ok(etiquetaDeAcuse('SIN_LEER', true).length > 0);
  assert.ok(etiquetaDeAcuse('ENTERADO', true).length > 0);
});

test('cuántas páginas hay', () => {
  assert.equal(totalDePaginas(0, 50), 1);
  assert.equal(totalDePaginas(50, 50), 1);
  assert.equal(totalDePaginas(51, 50), 2);
  assert.equal(totalDePaginas(10, 0), 1);
});

test('los adjuntos se nombran por lo que son, no por su MIME', () => {
  assert.equal(claseDeAdjunto('application/pdf'), 'PDF');
  assert.equal(claseDeAdjunto('IMAGE/PNG'), 'IMAGEN');
  assert.equal(claseDeAdjunto('application/zip'), 'OTRO');
  assert.equal(etiquetaDeAdjunto('application/pdf'), 'PDF');
  assert.equal(etiquetaDeAdjunto('image/jpeg'), 'Imagen');
  assert.equal(etiquetaDeAdjunto('text/plain'), 'Archivo');
});
