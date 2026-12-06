import test from 'node:test';
import assert from 'node:assert/strict';

import { ROLES_USUARIO, capacidadesDe, type RolUsuario } from '@escuela/dominio';
import { PESTANAS, vistaDe } from './vistas';

const de = (rol: RolUsuario | undefined) => vistaDe(capacidadesDe(rol));

test('el maestro ve Mensajes y Comunicados; manda comunicados y no recibe', () => {
  const v = de('DOCENTE');
  assert.deepEqual(v.pestanas, ['mensajes', 'comunicados']);
  assert.equal(v.mensajes, 'DOCENTE');
  assert.equal(v.mandaComunicados, true);
  assert.equal(v.recibeComunicados, false);
});

test('la familia ve Mensajes (lado familia) y Comunicados (los que recibe)', () => {
  const v = de('TUTOR');
  assert.deepEqual(v.pestanas, ['mensajes', 'comunicados']);
  assert.equal(v.mensajes, 'TUTOR');
  assert.equal(v.recibeComunicados, true);
  assert.equal(v.mandaComunicados, false);
});

test('el alumno solo ve Comunicados', () => {
  const v = de('ALUMNO');
  assert.deepEqual(v.pestanas, ['comunicados']);
  assert.equal(v.mensajes, null);
  assert.equal(v.recibeComunicados, true);
});

test('administración, dirección y rectoría solo ven Comunicados, los que mandan', () => {
  for (const rol of ['ADMIN', 'DIRECTOR', 'RECTOR'] as const) {
    const v = de(rol);
    assert.deepEqual(v.pestanas, ['comunicados'], rol);
    assert.equal(v.mensajes, null, rol);
    assert.equal(v.mandaComunicados, true, rol);
    assert.equal(v.recibeComunicados, false, rol);
  }
});

test('el soporte de la plataforma no ve nada: ni mensajes ni comunicados de un colegio', () => {
  const v = de('SUPER_ADMIN');
  assert.deepEqual(v.pestanas, []);
  assert.equal(v.mensajes, null);
  assert.equal(v.mandaComunicados, false);
  assert.equal(v.recibeComunicados, false);
});

test('una cuenta sin rol no ve nada', () => {
  assert.deepEqual(de(undefined).pestanas, []);
});

test('ningún otro cargo mensajea ni recibe lo que no le toca', () => {
  const conAlgo: RolUsuario[] = ['DOCENTE', 'TUTOR', 'ALUMNO', 'ADMIN', 'DIRECTOR', 'RECTOR'];
  for (const rol of ROLES_USUARIO) {
    if (conAlgo.includes(rol)) continue;
    assert.deepEqual(de(rol).pestanas, [], `${rol} no debería ver pestañas`);
  }
});

test('solo una cuenta que conversa tiene lado, y nunca los dos', () => {
  for (const rol of ROLES_USUARIO) {
    const c = capacidadesDe(rol);
    assert.ok(!(c.puedeMensajearFamilias && c.puedeMensajearDocentes), `${rol} no conversa de los dos lados`);
  }
});

test('las etiquetas de las pestañas', () => {
  assert.equal(PESTANAS.mensajes, 'Mensajes');
  assert.equal(PESTANAS.comunicados, 'Comunicados');
});

// Desde el 06-12-2026 (decisión de Adam) administración también revisa las reportadas, con la misma bitácora.
test('«conversaciones reportadas» se le ofrece a administración, dirección y rectoría, y a nadie más', () => {
  const quienes = ROLES_USUARIO.filter((rol) => capacidadesDe(rol).puedeRevisarConversacionReportada);
  assert.deepEqual([...quienes].sort(), ['ADMIN', 'DIRECTOR', 'RECTOR']);
  assert.equal(capacidadesDe('ADMIN').puedeRevisarConversacionReportada, true, 'administración revisa');
});
