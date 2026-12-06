import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cuerpoParaBitacora, sanear } from './redact';

describe('sanear (redacción de credenciales en bitácora)', () => {
  it('no deja la nota reservada de un justificante en la bitácora, pero sí la categoría', () => {
    const limpio = sanear({
      body: { alumnoId: 'a1', categoria: 'ENFERMEDAD', notaReservada: 'varicela, cita con el pediatra' },
    }) as { body: Record<string, unknown> };
    assert.equal(limpio.body.notaReservada, '[oculto]');
    assert.equal(limpio.body.categoria, 'ENFERMEDAD');
    assert.equal(limpio.body.alumnoId, 'a1');
  });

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

describe('sanear — ficha médica', () => {
  it('la bitácora no guarda ningún dato de salud del cuerpo', () => {
    const limpio = sanear({
      version: '2026-12-02T10:00:00.000Z',
      tipoSangre: 'O+',
      alergias: [{ sustancia: 'Penicilina', reaccion: 'Ronchas', gravedad: 'GRAVE' }],
      padecimientos: 'Asma',
      medicamentos: [{ nombre: 'Salbutamol', dosis: '2 disparos', horario: 'si hay crisis' }],
      indicaciones: 'Llamar a la mamá',
      contactos: [{ nombre: 'Ana', telefono: '2221234567' }],
      seguroAseguradora: 'GNP',
      seguroPoliza: 'X1',
      medicoNombre: 'Dr. Pérez',
      medicoTelefono: '2227654321',
    }) as Record<string, unknown>;
    assert.equal(limpio.version, '2026-12-02T10:00:00.000Z');
    for (const k of ['tipoSangre', 'alergias', 'padecimientos', 'medicamentos', 'indicaciones', 'contactos', 'seguroAseguradora', 'seguroPoliza', 'medicoNombre', 'medicoTelefono']) {
      assert.equal(limpio[k], '[oculto]', k);
    }
    assert.ok(!JSON.stringify(limpio).includes('Penicilina'));
  });
});

describe('cuerpoParaBitacora — el motivo libre de un justificante', () => {
  const RUTA = '/api/tenants/t1/justificantes';

  it('no guarda el motivo en texto libre que mandan los clientes viejos al registrar un justificante', () => {
    const cuerpo = { alumnoId: 'a1', desde: '2026-12-05', hasta: '2026-12-05', motivo: 'Varicela' };
    assert.deepEqual(cuerpoParaBitacora('POST', RUTA, cuerpo), { ...cuerpo, motivo: '[oculto]' });
    assert.deepEqual(cuerpoParaBitacora('POST', `${RUTA}?x=1`, cuerpo), { ...cuerpo, motivo: '[oculto]' });
    assert.equal(cuerpo.motivo, 'Varicela', 'no muta el cuerpo de la petición');
  });

  it('deja el motivo de una condonación, de un rechazo y de cualquier otra ruta', () => {
    const cuerpo = { motivo: 'Beca de excelencia' };
    assert.deepEqual(cuerpoParaBitacora('POST', '/api/tenants/t1/cobranza/cargos/c1/condonar', cuerpo), cuerpo);
    assert.deepEqual(cuerpoParaBitacora('POST', `${RUTA}/j1/rechazar`, cuerpo), cuerpo);
    assert.deepEqual(cuerpoParaBitacora('PATCH', RUTA, cuerpo), cuerpo);
  });

  it('un cuerpo sin motivo o que no es un objeto pasa igual', () => {
    const nuevo = { alumnoId: 'a1', categoria: 'OTRO', notaReservada: 'x' };
    assert.equal(cuerpoParaBitacora('POST', RUTA, nuevo), nuevo);
    assert.equal(cuerpoParaBitacora('POST', RUTA, undefined), undefined);
    assert.equal(cuerpoParaBitacora('POST', RUTA, 'texto'), 'texto');
  });
});

describe('verificación en dos pasos en la bitácora', () => {
  it('ni el código de la app ni el de respaldo ni el desafío ni el secreto se guardan', () => {
    const cuerpo = cuerpoParaBitacora('POST', '/api/auth/2fa/confirmar', { codigo: '123456' }) as Record<string, unknown>;
    assert.equal(cuerpo.codigo, '[oculto]');
    for (const ruta of ['/api/auth/2fa/respaldo/regenerar', '/api/auth/2fa/desactivar', '/api/auth/2fa/verificar?x=1']) {
      assert.equal((cuerpoParaBitacora('POST', ruta, { codigo: '123456' }) as Record<string, unknown>).codigo, '[oculto]', ruta);
    }
    const limpio = sanear({
      respaldo: 'K7M2P-9XQ4T',
      desafio: 'eyJhbGciOi.desafio',
      secreto: 'JBSWY3DPEHPK3PXP',
      otpauth: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP',
      codigosRespaldo: ['K7M2P-9XQ4T'],
    }) as Record<string, unknown>;
    for (const k of ['respaldo', 'desafio', 'secreto', 'otpauth', 'codigosRespaldo']) assert.equal(limpio[k], '[oculto]', k);
  });

  it('pero `codigo` en otras rutas se sigue leyendo (el código de un curso no es una credencial)', () => {
    const cuerpo = cuerpoParaBitacora('POST', '/api/tenants/t1/cursos', { codigo: 'MAT-101' }) as Record<string, unknown>;
    assert.equal(cuerpo.codigo, 'MAT-101');
    assert.equal((sanear({ codigo: 'MAT-101' }) as Record<string, unknown>).codigo, 'MAT-101');
  });

  it('el motivo de restablecer un 2FA sí queda (es el porqué)', () => {
    const limpio = sanear({ destinoId: 'dir', motivo: 'Perdió su teléfono' }) as Record<string, unknown>;
    assert.equal(limpio.motivo, 'Perdió su teléfono');
  });
});

describe('mensajes directos y comunicados: el texto no entra a la bitácora', () => {
  it('oculta el cuerpo de un mensaje y deja los ids que sirven para rastrearlo', () => {
    const limpio = sanear({
      params: { tenantId: 't1', id: 'conv1' },
      body: { cuerpo: 'Buenas tardes, su hijo tuvo fiebre en clase', clienteId: 'abc-123' },
    }) as { params: Record<string, unknown>; body: Record<string, unknown> };
    assert.equal(limpio.body.cuerpo, '[oculto]');
    assert.equal(limpio.body.clienteId, 'abc-123');
    assert.equal(limpio.params.id, 'conv1');
  });

  it('oculta la descripción de un reporte de conversación', () => {
    const limpio = sanear({ body: { descripcion: 'me escribió algo que no me gustó' } }) as {
      body: Record<string, unknown>;
    };
    assert.equal(limpio.body.descripcion, '[oculto]');
  });
});
