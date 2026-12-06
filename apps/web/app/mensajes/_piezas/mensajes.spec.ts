import test from 'node:test';
import assert from 'node:assert/strict';

import type { MensajeDeServidor } from '../../../lib/api-mensajes';
import {
  PREFIJO_LOCAL,
  accionDeTecla,
  anteponerAnteriores,
  confirmarEnvio,
  descartarLocal,
  estadoDeMensaje,
  fusionarConServidor,
  hayEnvioEnCurso,
  hayPorLeer,
  idMasAntiguo,
  marcarEnviando,
  marcarFallido,
  marcarLeidosLocalmente,
  mensajeLocal,
  nuevoClienteId,
  quitarMensaje,
  validarMensaje,
  validarReporte,
  type MensajeEnPantalla,
} from './mensajes';

const srv = (id: string, creadoEn: string, mio = false, leidoEn: string | null = null): MensajeDeServidor =>
  ({ id, creadoEn, mio, cuerpo: `texto ${id}`, leidoEn }) as MensajeDeServidor;

test('el estado de una burbuja mía: enviando, no se envió, enviado, visto', () => {
  const base = srv('m1', '2026-12-05T10:00:00Z', true);
  assert.equal(estadoDeMensaje(base), 'ENVIADO');
  assert.equal(estadoDeMensaje({ ...base, leidoEn: '2026-12-05T10:05:00Z' }), 'VISTO');
  assert.equal(estadoDeMensaje({ ...base, local: 'ENVIANDO' }), 'ENVIANDO');
  assert.equal(estadoDeMensaje({ ...base, local: 'FALLIDO' }), 'FALLIDO');
});

test('la burbuja de la otra persona no lleva estado', () => {
  assert.equal(estadoDeMensaje(srv('m2', '2026-12-05T10:00:00Z', false, '2026-12-05T10:01:00Z')), null);
});

test('un envío local nace «enviando», con id local y con su clienteId', () => {
  const m = mensajeLocal('Hola', 'abc', new Date('2026-12-05T10:00:00Z'));
  assert.equal(m.id, `${PREFIJO_LOCAL}abc`);
  assert.equal(m.clienteId, 'abc');
  assert.equal(m.local, 'ENVIANDO');
  assert.equal(m.mio, true);
  assert.equal(m.cuerpo, 'Hola');
  assert.equal(m.creadoEn, '2026-12-05T10:00:00.000Z');
});

test('fallar y reintentar conserva el MISMO clienteId: así el servidor no escribe dos veces', () => {
  const local = mensajeLocal('Hola', 'uuid-1');
  const fallido = marcarFallido([local], 'uuid-1', 'Sin señal');
  assert.equal(fallido[0].local, 'FALLIDO');
  assert.equal(fallido[0].errorDeEnvio, 'Sin señal');
  const otra = marcarEnviando(fallido, 'uuid-1');
  assert.equal(otra[0].local, 'ENVIANDO');
  assert.equal(otra[0].clienteId, 'uuid-1');
  assert.equal('errorDeEnvio' in otra[0], false);
});

test('confirmar el envío cambia la burbuja local por la del servidor, una sola vez', () => {
  const lista: MensajeEnPantalla[] = [srv('m1', '2026-12-05T09:00:00Z'), mensajeLocal('Hola', 'u1')];
  const confirmada = confirmarEnvio(lista, 'u1', srv('m2', '2026-12-05T10:00:00Z', true));
  assert.deepEqual(confirmada.map((m) => m.id), ['m1', 'm2']);
  assert.equal(confirmada.some((m) => m.local), false);
});

test('si el sondeo ya trajo ese mensaje, confirmar no lo duplica', () => {
  const lista: MensajeEnPantalla[] = [srv('m2', '2026-12-05T10:00:00Z', true), mensajeLocal('Hola', 'u1')];
  const confirmada = confirmarEnvio(lista, 'u1', srv('m2', '2026-12-05T10:00:00Z', true));
  assert.deepEqual(confirmada.map((m) => m.id), ['m2']);
});

test('descartar un envío fallido lo quita; hay envío en curso solo mientras se manda', () => {
  const l = mensajeLocal('Hola', 'u1');
  assert.equal(hayEnvioEnCurso([l]), true);
  assert.equal(hayEnvioEnCurso(marcarFallido([l], 'u1', 'x')), false);
  assert.deepEqual(descartarLocal([l], 'u1'), []);
});

test('el sondeo conserva lo ya cargado hacia atrás y los envíos locales al final', () => {
  const actuales: MensajeEnPantalla[] = [
    srv('m1', '2026-12-05T08:00:00Z'),
    srv('m2', '2026-12-05T09:00:00Z'),
    srv('m3', '2026-12-05T10:00:00Z'),
    mensajeLocal('en camino', 'u9', new Date('2026-12-05T10:30:00Z')),
  ];
  const recientes = [srv('m2', '2026-12-05T09:00:00Z'), srv('m3', '2026-12-05T10:00:00Z'), srv('m4', '2026-12-05T10:20:00Z')];
  const r = fusionarConServidor(actuales, recientes, true, false);
  assert.deepEqual(r.mensajes.map((m) => m.id), ['m1', 'm2', 'm3', 'm4', `${PREFIJO_LOCAL}u9`]);
  // Hay un mensaje más viejo cargado: lo que sabíamos de «hay más» (previo) manda.
  assert.equal(r.hayMas, true);
});

test('el sondeo sin nada más viejo cargado usa el hayMas del servidor', () => {
  const r = fusionarConServidor([srv('m2', '2026-12-05T09:00:00Z')], [srv('m2', '2026-12-05T09:00:00Z')], false, true);
  assert.equal(r.hayMas, true);
  assert.equal(r.mensajes.length, 1);
});

test('«Cargar anteriores» antepone sin repetir', () => {
  const actuales = [srv('m3', '2026-12-05T10:00:00Z'), srv('m4', '2026-12-05T11:00:00Z')];
  const r = anteponerAnteriores(actuales, [srv('m1', '2026-12-05T08:00:00Z'), srv('m2', '2026-12-05T09:00:00Z'), srv('m3', '2026-12-05T10:00:00Z')]);
  assert.deepEqual(r.map((m) => m.id), ['m1', 'm2', 'm3', 'm4']);
});

test('el ancla de «Cargar anteriores» es el más viejo del servidor, no una burbuja local', () => {
  assert.equal(idMasAntiguo([mensajeLocal('x', 'u'), srv('m5', '2026-12-05T10:00:00Z')]), 'm5');
  assert.equal(idMasAntiguo([mensajeLocal('x', 'u')]), null);
  assert.equal(idMasAntiguo([]), null);
});

test('hay por leer solo si la otra persona escribió algo que aún no leí', () => {
  assert.equal(hayPorLeer([srv('m1', '2026-12-05T10:00:00Z', false)]), true);
  assert.equal(hayPorLeer([srv('m1', '2026-12-05T10:00:00Z', false, '2026-12-05T10:01:00Z')]), false);
  assert.equal(hayPorLeer([srv('m1', '2026-12-05T10:00:00Z', true)]), false);
  const leidos = marcarLeidosLocalmente([srv('m1', '2026-12-05T10:00:00Z', false), srv('m2', '2026-12-05T10:01:00Z', true)]);
  assert.ok(leidos[0].leidoEn);
  assert.equal(leidos[1].leidoEn, null);
});

test('ocultar un mensaje lo quita de la lista', () => {
  assert.deepEqual(quitarMensaje([srv('a', '2026-12-05T10:00:00Z'), srv('b', '2026-12-05T10:01:00Z')], 'a').map((m) => m.id), ['b']);
});

test('el compositor: vacío y solo espacios no se pueden mandar, y dice por qué', () => {
  for (const t of ['', '   ', '\n\n \t']) {
    const v = validarMensaje(t);
    assert.equal(v.valido, false);
    assert.ok(v.motivo);
  }
});

test('el compositor: 2000 caracteres caben, 2001 no', () => {
  assert.equal(validarMensaje('a'.repeat(2000)).valido, true);
  assert.equal(validarMensaje('a'.repeat(2000)).restantes, 0);
  const v = validarMensaje('a'.repeat(2001));
  assert.equal(v.valido, false);
  assert.equal(v.restantes, -1);
  assert.match(v.motivo ?? '', /quita 1/);
});

test('los espacios de las orillas no cuentan (el servidor los recorta)', () => {
  assert.equal(validarMensaje(`  ${'a'.repeat(2000)}  `).valido, true);
});

test('el reporte: 1 a 1000 caracteres', () => {
  assert.equal(validarReporte('', 1000).valido, false);
  assert.equal(validarReporte('x', 1000).valido, true);
  assert.equal(validarReporte('x'.repeat(1000), 1000).valido, true);
  assert.equal(validarReporte('x'.repeat(1001), 1000).valido, false);
});

test('Enter manda; Shift+Enter baja de renglón; componer una palabra no manda', () => {
  assert.equal(accionDeTecla({ key: 'Enter', shiftKey: false }), 'ENVIAR');
  assert.equal(accionDeTecla({ key: 'Enter', shiftKey: true }), 'NADA');
  assert.equal(accionDeTecla({ key: 'Enter', shiftKey: false, isComposing: true }), 'NADA');
  assert.equal(accionDeTecla({ key: 'a', shiftKey: false }), 'NADA');
});

test('un clienteId es un uuid v4, y sin crypto.randomUUID se arma uno válido', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(nuevoClienteId(), UUID);
  assert.match(nuevoClienteId({}), UUID);
  assert.match(nuevoClienteId({ getRandomValues: (a) => a.fill(7) }), UUID);
  assert.notEqual(nuevoClienteId({}), nuevoClienteId({}));
  assert.equal(nuevoClienteId({ randomUUID: () => 'fijo' }), 'fijo');
});
