/**
 * Primer ingreso a producción (03-12-2026): una contraseña mal escrita salía
 * como «Tu sesión expiró». Aquí se fija que el login diga lo que pasó y que
 * un 401 en cualquier otra ruta siga siendo «sesión expirada».
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { api, normalizarError, NoAutenticado } from './api';

const fetchOriginal = globalThis.fetch;
const almacen = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => almacen.get(k) ?? null,
  setItem: (k: string, v: string) => void almacen.set(k, v),
  removeItem: (k: string) => void almacen.delete(k),
};

function responder(status: number, cuerpo: unknown) {
  globalThis.fetch = (async () => new Response(JSON.stringify(cuerpo), { status })) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe('Errores del login', () => {
  it('correo o contraseña mal escritos no dicen «sesión expiró»', async () => {
    responder(401, { message: 'Credenciales inválidas' });
    const err = await api.login('a@b.mx', 'mal').catch((e) => e);
    const n = normalizarError(err);
    assert.equal(n.titulo, 'No pudimos entrar');
    assert.match(n.mensaje, /correo o la contraseña no coinciden/);
    assert.notEqual(n.causa, 'sesion');
  });

  it('un 401 fuera del login sigue siendo sesión vencida', () => {
    assert.equal(normalizarError(new NoAutenticado()).causa, 'sesion');
  });

  it('el login bueno guarda el token', async () => {
    responder(200, { accessToken: 'tk', usuario: { id: 'u', rol: 'SUPER_ADMIN' } });
    const u = await api.login('a@b.mx', 'bien');
    assert.equal(u.id, 'u');
    assert.equal(almacen.get('token'), 'tk');
  });
});
