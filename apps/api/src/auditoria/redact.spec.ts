import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanear } from './redact';

describe('sanear (redacción de credenciales en bitácora)', () => {
  it('oculta secretKey, password y accessToken a cualquier profundidad', () => {
    const limpio = sanear({
      accion: 'login',
      password: 'ClaveQueNoDebeSalir',
      detalle: {
        secretKey: 'SkRealNoLoguear12',
        nested: { accessToken: 'tokABCDEF123456', doorId: 'd1' },
      },
    }) as Record<string, unknown>;

    assert.equal(limpio.accion, 'login');
    assert.equal(limpio.password, '[oculto]');
    const detalle = limpio.detalle as Record<string, unknown>;
    assert.equal(detalle.secretKey, '[oculto]');
    const nested = detalle.nested as Record<string, unknown>;
    assert.equal(nested.accessToken, '[oculto]');
    assert.equal(nested.doorId, 'd1');
  });

  it('oculta respaldoPin y code (QR) del pase temporal', () => {
    const limpio = sanear({
      visitaId: 'v1',
      respaldoPin: '9988',
      code: 'QR_EN_BASE64',
    }) as Record<string, unknown>;
    assert.equal(limpio.visitaId, 'v1');
    assert.equal(limpio.respaldoPin, '[oculto]');
    assert.equal(limpio.code, '[oculto]');
  });

  it('oculta photoData / photoUrl / personInfo del enrolamiento facial', () => {
    const limpio = sanear({
      alumnoId: 'a1',
      photoData: 'iVBORw0KGgoAAAANSUhEUgAA' + 'A'.repeat(600),
      photoUrl: 'https://ejemplo/rostro.jpg',
      personInfo: { face: 'base64…' },
    }) as Record<string, unknown>;
    assert.equal(limpio.alumnoId, 'a1');
    assert.equal(limpio.photoData, '[oculto]');
    assert.equal(limpio.photoUrl, '[oculto]');
    assert.equal(limpio.personInfo, '[oculto]');
  });
});
