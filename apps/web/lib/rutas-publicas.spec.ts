import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { esRutaPublica, esRutaSinMenu, leerTokenDelEnlace } from './rutas-publicas';

describe('rutas públicas', () => {
  it('solo las tres pantallas de contraseña, el código de dos pasos y el regreso del pago de la app se abren sin sesión', () => {
    for (const r of ['/bienvenida', '/olvide', '/restablecer', '/restablecer/', '/olvide/', '/verificar', '/verificar/', '/pago-listo']) {
      assert.equal(esRutaPublica(r), true, r);
    }
    for (const r of ['/', '/usuarios', '/bienvenida/otra', '/soporte', '/familia', '/cuenta/dos-pasos', '/verificar/otra', '', null, undefined]) {
      assert.equal(esRutaPublica(r), false, String(r));
    }
  });

  it('el alta de la verificación en dos pasos pide sesión pero se hace sin el menú del panel', () => {
    assert.equal(esRutaPublica('/cuenta/dos-pasos'), false);
    for (const r of ['/cuenta/dos-pasos', '/cuenta/dos-pasos/', '/verificar', '/olvide']) {
      assert.equal(esRutaSinMenu(r), true, r);
    }
    for (const r of ['/', '/cuenta', '/usuarios', '/cuenta/dos-pasos/otra', '', null, undefined]) {
      assert.equal(esRutaSinMenu(r), false, String(r));
    }
  });

  it('lee el token del fragmento (como lo manda el correo) y de la consulta (como lo pega una persona)', () => {
    assert.equal(leerTokenDelEnlace({ hash: '#token=abc_DEF-123', search: '' }), 'abc_DEF-123');
    assert.equal(leerTokenDelEnlace({ hash: '', search: '?token=abc_DEF-123' }), 'abc_DEF-123');
    // si vienen los dos manda el fragmento, que es el que emite el servidor
    assert.equal(
      leerTokenDelEnlace({ hash: '#token=del-fragmento', search: '?token=de-la-consulta' }),
      'del-fragmento',
    );
  });

  it('sin token, vacío o solo espacios: null', () => {
    assert.equal(leerTokenDelEnlace({ hash: '', search: '' }), null);
    assert.equal(leerTokenDelEnlace({ hash: '#token=', search: '' }), null);
    assert.equal(leerTokenDelEnlace({ hash: '#token=%20%20', search: '' }), null);
    assert.equal(leerTokenDelEnlace({ hash: '#otra=1', search: '?x=2' }), null);
  });
});
