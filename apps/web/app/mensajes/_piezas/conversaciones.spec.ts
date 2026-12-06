import test from 'node:test';
import assert from 'node:assert/strict';

import type { Contacto, ConversacionDeLista } from '../../../lib/api-mensajes';
import {
  avisoDeFamiliasSinCuenta,
  coincide,
  etiquetaDeNoLeidos,
  filtrarContactos,
  filtrarConversaciones,
  hayMasPaginas,
  noLeidosEnPalabras,
  normalizar,
  palomitasDeUltimo,
  unirPaginas,
  vacioDeContactos,
} from './conversaciones';

const conv = (id: string, nombre: string, extra: Partial<ConversacionDeLista> = {}): ConversacionDeLista =>
  ({
    id,
    contraparte: { id: `p-${id}`, nombre, detalle: 'Madre de Ana López' },
    ultimo: { extracto: 'Gracias por avisar', creadoEn: '2026-12-05T10:00:00Z', mio: false, visto: false },
    noLeidos: 0,
    ...extra,
  }) as ConversacionDeLista;

test('buscar ignora acentos y mayúsculas', () => {
  assert.equal(normalizar('  María   LÓPEZ '), 'maria lopez');
  assert.equal(coincide('lopez', 'Ana López'), true);
  assert.equal(coincide('ANA lop', 'Ana López'), true);
  assert.equal(coincide('xyz', 'Ana López'), false);
  assert.equal(coincide('', 'cualquier cosa'), true);
  assert.equal(coincide('   ', null, undefined), true);
});

test('buscar exige todas las palabras, en cualquier campo', () => {
  assert.equal(coincide('madre ana', 'Madre de Ana López', 'otro'), true);
  assert.equal(coincide('madre pedro', 'Madre de Ana López'), false);
});

test('filtrar conversaciones: por nombre, detalle o extracto', () => {
  const lista = [conv('1', 'Laura Pérez'), conv('2', 'Jorge Ruiz', { ultimo: { extracto: 'Mañana hay junta', creadoEn: '2026-12-05T10:00:00Z', mio: true, visto: true } as ConversacionDeLista['ultimo'] })];
  assert.deepEqual(filtrarConversaciones(lista, 'perez').map((c) => c.id), ['1']);
  assert.deepEqual(filtrarConversaciones(lista, 'junta').map((c) => c.id), ['2']);
  assert.deepEqual(filtrarConversaciones(lista, 'ana lopez').map((c) => c.id), ['1', '2']);
  assert.deepEqual(filtrarConversaciones(lista, 'nadie'), []);
  assert.equal(filtrarConversaciones(lista, '').length, 2);
});

test('filtrar contactos', () => {
  const cs: Contacto[] = [
    { id: 'a', nombre: 'Laura Pérez', detalle: 'Madre de Ana', conversacionId: null } as Contacto,
    { id: 'b', nombre: 'Jorge Ruiz', detalle: 'Padre de Luis', conversacionId: 'c1' } as Contacto,
  ];
  assert.deepEqual(filtrarContactos(cs, 'luis').map((c) => c.id), ['b']);
});

test('las palomitas del extracto solo cuando el último mensaje es mío', () => {
  assert.equal(palomitasDeUltimo(null), null);
  assert.equal(palomitasDeUltimo({ mio: false, visto: true } as ConversacionDeLista['ultimo']), null);
  assert.equal(palomitasDeUltimo({ mio: true, visto: false } as ConversacionDeLista['ultimo']), 'ENVIADO');
  assert.equal(palomitasDeUltimo({ mio: true, visto: true } as ConversacionDeLista['ultimo']), 'VISTO');
});

test('el contador de no leídos: nada si es cero, 99+ si pasa de 99', () => {
  assert.equal(etiquetaDeNoLeidos(0), null);
  assert.equal(etiquetaDeNoLeidos(-3), null);
  assert.equal(etiquetaDeNoLeidos(Number.NaN), null);
  assert.equal(etiquetaDeNoLeidos(7), '7');
  assert.equal(etiquetaDeNoLeidos(99), '99');
  assert.equal(etiquetaDeNoLeidos(100), '99+');
  assert.equal(noLeidosEnPalabras(1), '1 mensaje sin leer');
  assert.equal(noLeidosEnPalabras(3), '3 mensajes sin leer');
});

test('el aviso de las familias sin cuenta', () => {
  assert.equal(avisoDeFamiliasSinCuenta(0), null);
  assert.match(avisoDeFamiliasSinCuenta(1) ?? '', /^1 familia /);
  assert.match(avisoDeFamiliasSinCuenta(12) ?? '', /^12 familias /);
});

test('más páginas mientras la lista no llegue al total', () => {
  assert.equal(hayMasPaginas({ pagina: 1, porPagina: 30, total: 31 }), true);
  assert.equal(hayMasPaginas({ pagina: 1, porPagina: 30, total: 30 }), false);
  assert.equal(hayMasPaginas({ pagina: 2, porPagina: 30, total: 61 }), true);
});

test('unir páginas no repite una conversación y respeta el orden de llegada', () => {
  const r = unirPaginas([conv('1', 'A'), conv('2', 'B')], [conv('2', 'B'), conv('3', 'C')], [conv('1', 'A')]);
  assert.deepEqual(r.map((c) => c.id), ['1', '2', '3']);
  assert.deepEqual(unirPaginas(), []);
});

test('el vacío del selector depende de qué lado escribe', () => {
  assert.match(vacioDeContactos('DOCENTE').titulo, /familias/);
  assert.match(vacioDeContactos('TUTOR').titulo, /maestros/);
});
