import test from 'node:test';
import assert from 'node:assert/strict';

import type { UsuarioDelPanel } from '../../../lib/api';
import {
  FILTRO_INICIAL,
  delAmbito,
  estadoDeInvitacion,
  filtrarUsuarios,
  hayFiltro,
  porInvitar,
  rolesPresentes,
  sinFiltros,
} from './filtro';

const u = (nombre: string, rol: UsuarioDelPanel['rol'], activo = true, ultimoAcceso: string | null = '2026-11-01'): UsuarioDelPanel => ({
  id: nombre,
  email: `${nombre.split(' ')[0]!.toLowerCase()}@x.mx`,
  nombre,
  rol,
  activo,
  tenantId: 't',
  ultimoAcceso,
  creadoEn: '2026-01-01',
});

const LISTA = [
  u('Beatriz Ramírez', 'DOCENTE'),
  u('Alfonso Rojas', 'DOCENTE', true, null),
  u('Director Demo', 'DIRECTOR'),
  u('Ex Recepción', 'RECEPCION', false),
];

test('sin filtro, todas', () => {
  assert.equal(filtrarUsuarios(LISTA, FILTRO_INICIAL).length, 4);
  assert.equal(hayFiltro(FILTRO_INICIAL), false);
});

test('busca sin acentos ni mayúsculas, por nombre o correo, todas las palabras', () => {
  const r = (texto: string) => filtrarUsuarios(LISTA, { ...FILTRO_INICIAL, texto }).map((x) => x.nombre);
  assert.deepEqual(r('RAMIREZ'), ['Beatriz Ramírez']);
  assert.deepEqual(r('alfonso@'), ['Alfonso Rojas']);
  assert.deepEqual(r('demo director'), ['Director Demo']);
  assert.deepEqual(r('nadie'), []);
});

test('por rol y por estado, combinables', () => {
  assert.equal(filtrarUsuarios(LISTA, { ...FILTRO_INICIAL, rol: 'DOCENTE' }).length, 2);
  assert.deepEqual(
    filtrarUsuarios(LISTA, { ...FILTRO_INICIAL, rol: 'DOCENTE', estado: 'sin-estrenar' }).map((x) => x.nombre),
    ['Alfonso Rojas'],
  );
  assert.deepEqual(
    filtrarUsuarios(LISTA, { ...FILTRO_INICIAL, estado: 'sin-acceso' }).map((x) => x.nombre),
    ['Ex Recepción'],
  );
  assert.equal(filtrarUsuarios(LISTA, { ...FILTRO_INICIAL, estado: 'activas' }).length, 3);
});

test('roles presentes con su conteo', () => {
  assert.deepEqual(new Map(rolesPresentes(LISTA)).get('DOCENTE'), 2);
  assert.equal(rolesPresentes([]).length, 0);
});

const FAMILIAS = [u('Tutor Uno', 'TUTOR', true, null), u('Tutor Dos', 'TUTOR'), u('Alumno Uno', 'ALUMNO')];

test('personal y familias son dos listas: ninguna tapa a la otra', () => {
  const todo = [...LISTA, ...FAMILIAS];
  assert.equal(filtrarUsuarios(todo, FILTRO_INICIAL).length, 4);
  assert.equal(filtrarUsuarios(todo, { ...FILTRO_INICIAL, ambito: 'familias' }).length, 3);
  assert.equal(delAmbito(todo, 'personal').length, 4);
  assert.equal(delAmbito(todo, 'familias').length, 3);
  // el filtro de «sin estrenar» solo cuenta la pestaña en la que estás
  assert.equal(filtrarUsuarios(todo, { ...FILTRO_INICIAL, estado: 'sin-estrenar' }).length, 1);
  assert.equal(filtrarUsuarios(todo, { ...FILTRO_INICIAL, ambito: 'familias', estado: 'sin-estrenar' }).length, 1);
});

test('la pestaña no es un filtro: no cuenta para «hay filtro» y «quitar filtros» no la cambia', () => {
  const enFamilias = { ...FILTRO_INICIAL, ambito: 'familias' as const };
  assert.equal(hayFiltro(enFamilias), false);
  const acotado = { ...enFamilias, texto: 'x', rol: 'TUTOR' as const, estado: 'activas' as const };
  assert.equal(hayFiltro(acotado), true);
  assert.deepEqual(sinFiltros(acotado), enFamilias);
});

test('el estado de la invitación sale de si entró, si el enlace vive y si alguna vez se mandó', () => {
  const base = u('Persona Prueba', 'CAJA', true, null);
  assert.equal(estadoDeInvitacion({ ...base, ultimoAcceso: '2026-12-01' }), 'estrenada');
  assert.equal(estadoDeInvitacion({ ...base, invitadoEn: '2026-12-05', invitacionVigente: true }), 'vigente');
  assert.equal(estadoDeInvitacion({ ...base, invitadoEn: '2026-11-01', invitacionVigente: false }), 'vencida');
  assert.equal(estadoDeInvitacion(base), 'sin-invitar');
  // si ya entró, un enlace viejo no la regresa a «vencida»
  assert.equal(estadoDeInvitacion({ ...base, ultimoAcceso: '2026-12-01', invitadoEn: '2026-11-01' }), 'estrenada');
});

test('un reenvío masivo llega a las activas que nunca han entrado, y no a quien lo pulsa', () => {
  const lista = [
    u('Yo Mismo', 'ADMIN', true, null),
    u('Nueva Cuenta', 'CAJA', true, null),
    u('Ya Entró', 'DOCENTE'),
    u('Sin Acceso', 'RECEPCION', false, null),
  ];
  assert.deepEqual(
    porInvitar(lista, 'Yo Mismo').map((x) => x.nombre),
    ['Nueva Cuenta'],
  );
  assert.deepEqual(porInvitar([], null), []);
});

test('el reenvío masivo cuenta solo las que faltan: a quien se le mandó hace menos de una hora no', () => {
  const ahora = new Date('2026-12-05T12:00:00Z').getTime();
  const lista = [
    { ...u('Recien Invitada', 'CAJA', true, null), invitadoEn: '2026-12-05T11:30:00Z' },
    { ...u('Invitada Ayer', 'CAJA', true, null), invitadoEn: '2026-12-04T11:30:00Z' },
    u('Nunca Invitada', 'CAJA', true, null),
  ];
  assert.deepEqual(
    porInvitar(lista, null, ahora).map((x) => x.nombre),
    ['Invitada Ayer', 'Nunca Invitada'],
  );
});
