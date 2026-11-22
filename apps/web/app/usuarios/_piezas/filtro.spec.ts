import test from 'node:test';
import assert from 'node:assert/strict';

import type { UsuarioDelPanel } from '../../../lib/api';
import { FILTRO_INICIAL, filtrarUsuarios, hayFiltro, rolesPresentes } from './filtro';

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
