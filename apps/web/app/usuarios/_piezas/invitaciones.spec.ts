import test from 'node:test';
import assert from 'node:assert/strict';

import { mensajeDeInvitacion, mensajeDeLote } from './invitaciones';

const lote = (p: Partial<Parameters<typeof mensajeDeLote>[0]> = {}) => ({
  elegibles: 10,
  enviadas: 10,
  registradas: 0,
  omitidasRecientes: 0,
  fallidas: 0,
  restantes: 0,
  ...p,
});

test('una invitación que salió lo dice con el correo; la de bitácora NO dice que salió', () => {
  const salio = mensajeDeInvitacion('Ana', 'ana@x.mx', { enviado: true, registrada: false, motivo: null });
  assert.equal(salio.tipo, 'exito');
  assert.match(salio.texto, /enviada a ana@x\.mx/);
  const bitacora = mensajeDeInvitacion('Ana', 'ana@x.mx', { enviado: false, registrada: true, motivo: 'modo bitácora' });
  assert.equal(bitacora.tipo, 'info');
  assert.match(bitacora.texto, /no llegó/);
  assert.doesNotMatch(bitacora.texto, /enviada a/);
});

test('un fallo del correo avisa y manda a reenviar, sin culpar al alta', () => {
  const m = mensajeDeInvitacion('Ana', 'ana@x.mx', { enviado: false, registrada: false, motivo: 'Falta CORREO_REMITENTE' }, true);
  assert.equal(m.tipo, 'aviso');
  assert.match(m.texto, /está creada/);
  assert.match(m.texto, /no salió \(Falta CORREO_REMITENTE\)/);
});

test('un alta con contraseña entregada en persona no menciona invitación', () => {
  assert.deepEqual(mensajeDeInvitacion('Ana', 'ana@x.mx', null, true), { tipo: 'exito', texto: 'La cuenta de Ana está creada.' });
});

test('el lote cuenta lo que salió, lo que quedó en bitácora, lo repetido, lo fallido y lo pendiente', () => {
  assert.deepEqual(mensajeDeLote(lote()), { tipo: 'exito', texto: '10 invitaciones salieron.' });
  const mixto = mensajeDeLote(lote({ enviadas: 6, registradas: 2, omitidasRecientes: 1, fallidas: 1, restantes: 5 }));
  assert.equal(mixto.tipo, 'aviso');
  for (const parte of ['4 invitaciones salieron', '2 quedaron registradas', '1 ya tenía una de hace menos de una hora', '1 no salió', '5 quedan por mandar']) {
    assert.ok(mixto.texto.includes(parte), parte);
  }
  assert.equal(mensajeDeLote(lote({ elegibles: 0, enviadas: 0 })).tipo, 'info');
  assert.match(mensajeDeLote(lote({ elegibles: 0, enviadas: 0 })).texto, /todas las activas ya entraron/);
  // sin nada que mandar porque ya se mandó hace poco: no se dice que «ya entraron»
  assert.match(mensajeDeLote(lote({ elegibles: 0, enviadas: 0, omitidasRecientes: 12 })).texto, /12 cuentas.*menos de una hora/);
  // solo bitácora: no es éxito aunque no haya fallos
  assert.equal(mensajeDeLote(lote({ enviadas: 3, registradas: 3, elegibles: 3 })).tipo, 'info');
});
