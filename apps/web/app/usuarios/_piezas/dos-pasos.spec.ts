import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { motivoLimpio, motivoValido, puedeRestablecerDosPasos, type QuienRestablece } from './dos-pasos';

/**
 * Restablecer la verificación en dos pasos de otra cuenta (pedido de la coordinación, 05-12-2026). El servidor vuelve
 * a decidir todo; esto solo evita ofrecer un botón que va a contestar 403.
 */
const admin: QuienRestablece = { id: 'adm', rol: 'ADMIN', tenantId: 't1' };
const directora = { id: 'dir', rol: 'DIRECTOR' as const, totpActivo: true };

describe('quién ve «Restablecer la verificación»', () => {
  it('administración, sobre otra cuenta que la tiene activa', () => {
    assert.deepEqual(puedeRestablecerDosPasos(directora, admin), { visible: true, puede: true, porQueNo: null });
  });

  it('una cuenta sin verificación activa no tiene nada que restablecer: ni se ofrece', () => {
    for (const totpActivo of [false, undefined]) {
      assert.deepEqual(puedeRestablecerDosPasos({ ...directora, totpActivo }, admin), { visible: false, puede: false, porQueNo: null });
    }
  });

  it('nadie la suya: el botón se ve pero no se puede pulsar, y dice por qué y con quién ir', () => {
    const r = puedeRestablecerDosPasos({ id: 'adm', rol: 'ADMIN', totpActivo: true }, admin);
    assert.equal(r.visible, true);
    assert.equal(r.puede, false);
    assert.match(r.porQueNo ?? '', /otra persona de administración/);
  });

  it('quien entra «como» administración (rectoría, dirección académica) no restablece: manda el rol real', () => {
    for (const real of ['RECTOR', 'DIRECTOR_ACADEMICO', 'DIRECTOR', 'CONTROL_ESCOLAR', 'CAJA'] as const) {
      const como: QuienRestablece = { ...admin, rol: 'ADMIN', rolReal: real };
      assert.equal(puedeRestablecerDosPasos(directora, como).visible, false, real);
    }
  });

  it('los demás roles no la ven', () => {
    for (const rol of ['DIRECTOR', 'DOCENTE', 'TUTOR', 'OPERADOR', 'RECEPCION', 'ALUMNO'] as const) {
      assert.equal(puedeRestablecerDosPasos(directora, { id: 'x', rol, tenantId: 't1' }).visible, false, rol);
    }
  });

  it('superadministración solo dentro de la sesión de soporte (con el plantel anclado), nunca a secas', () => {
    assert.equal(puedeRestablecerDosPasos(directora, { id: 'sa', rol: 'SUPER_ADMIN', tenantId: null }).visible, false);
    assert.equal(puedeRestablecerDosPasos(directora, { id: 'sa', rol: 'SUPER_ADMIN', tenantId: 't1' }).puede, true);
  });

  it('una cuenta de superadministración no la restablece una administración del plantel', () => {
    const r = puedeRestablecerDosPasos({ id: 'sa', rol: 'SUPER_ADMIN', totpActivo: true }, admin);
    assert.equal(r.puede, false);
    assert.match(r.porQueNo ?? '', /superadministrador/);
  });
});

describe('el motivo, obligatorio', () => {
  it('de 10 a 300 caracteres, ya sin los espacios que sobran', () => {
    assert.equal(motivoValido(''), false);
    assert.equal(motivoValido('   perdió   '), false);
    assert.equal(motivoValido('Perdió su teléfono.'), true);
    assert.equal(motivoValido('x'.repeat(300)), true);
    assert.equal(motivoValido('x'.repeat(301)), false);
    assert.equal(motivoValido('a'.repeat(5) + ' '.repeat(40) + 'b'.repeat(3)), false);
  });

  it('se manda limpio: sin espacios al borde ni repetidos', () => {
    assert.equal(motivoLimpio('  Perdió   su \n teléfono. '), 'Perdió su teléfono.');
  });
});
