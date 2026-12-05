import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  alcanceDeDireccion,
  alumnoEnAlcance,
  direccionConAlcance,
  grupoEnAlcance,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  type AlcanceDireccion,
} from './alcance-direccion';

/**
 * Regla de Adam, 05-12-2026 (a): cada DIRECTOR ve solo su nivel o carrera;
 * RECTOR y ADMIN ven todo. Datos de menores: lo que no se asignó no se ve.
 */

const PRIMARIA: AlcanceDireccion = { tipo: 'RECORTADO', niveles: ['PRIMARIA'], programaIds: [] };
const ISC: AlcanceDireccion = { tipo: 'RECORTADO', niveles: [], programaIds: ['prog-isc'] };

describe('direccionConAlcance: a quién se le recorta', () => {
  it('solo a una DIRECTOR de verdad', () => {
    assert.equal(direccionConAlcance({ rol: 'DIRECTOR' }), true);
    assert.equal(direccionConAlcance({ rol: 'DIRECTOR', rolReal: 'DIRECTOR' }), true);
  });

  it('rectoría entra como DIRECTOR por equivalencia y ve todo', () => {
    assert.equal(direccionConAlcance({ rol: 'DIRECTOR', rolReal: 'RECTOR' }), false);
  });

  it('los demás papeles que actúan como dirección no se recortan (la decisión es solo de DIRECTOR)', () => {
    for (const rolReal of [
      'DIRECTOR_ACADEMICO',
      'CONTROL_ESCOLAR',
      'PREFECTO',
      'ORIENTADOR',
      'CAJA',
    ] as const) {
      assert.equal(direccionConAlcance({ rol: 'DIRECTOR', rolReal }), false, rolReal);
    }
  });

  it('administración y superadministración ven todo', () => {
    for (const rol of ['ADMIN', 'SUPER_ADMIN', 'RECTOR'] as const) {
      assert.equal(direccionConAlcance({ rol }), false, rol);
    }
  });

  it('un docente o una familia no son dirección', () => {
    for (const rol of ['DOCENTE', 'TUTOR', 'ALUMNO', 'OPERADOR', 'RECEPCION'] as const) {
      assert.equal(direccionConAlcance({ rol }), false, rol);
    }
  });
});

describe('alcanceDeDireccion: qué ve esa cuenta', () => {
  it('administración y rectoría: todo, aunque tengan filas de alcance', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'ADMIN' }, [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }]),
      { tipo: 'TODO' },
    );
    assert.deepEqual(alcanceDeDireccion({ rol: 'DIRECTOR', rolReal: 'RECTOR' }, []), { tipo: 'TODO' });
  });

  it('dirección sin ninguna asignación: falla cerrado (SIN_ASIGNAR), no «todo el plantel»', () => {
    assert.deepEqual(alcanceDeDireccion({ rol: 'DIRECTOR' }, []), { tipo: 'SIN_ASIGNAR' });
  });

  it('dirección con un nivel: solo ese nivel', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'DIRECTOR' }, [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }]),
      PRIMARIA,
    );
  });

  it('dirección con una carrera: solo esa carrera', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'DIRECTOR' }, [
        { papel: 'COORDINADOR_PROGRAMA', programaId: 'prog-isc' },
      ]),
      ISC,
    );
  });

  it('suma varios niveles y carreras sin repetir', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'DIRECTOR' }, [
        { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' },
        { papel: 'COORDINADOR_NIVEL', nivel: 'SECUNDARIA' },
        { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' },
        { papel: 'COORDINADOR_PROGRAMA', programaId: 'prog-isc' },
      ]),
      { tipo: 'RECORTADO', niveles: ['PRIMARIA', 'SECUNDARIA'], programaIds: ['prog-isc'] },
    );
  });

  it('el papel de titular de grupo no abre el alcance de dirección', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'DIRECTOR' }, [{ papel: 'TITULAR_GRUPO', nivel: null }]),
      { tipo: 'SIN_ASIGNAR' },
    );
  });

  it('una fila coja (nivel o carrera vacíos) no concede nada', () => {
    assert.deepEqual(
      alcanceDeDireccion({ rol: 'DIRECTOR' }, [
        { papel: 'COORDINADOR_NIVEL', nivel: null },
        { papel: 'COORDINADOR_PROGRAMA', programaId: null },
      ]),
      { tipo: 'SIN_ASIGNAR' },
    );
  });
});

describe('alumnoEnAlcance y grupoEnAlcance', () => {
  it('TODO ve todo', () => {
    assert.equal(alumnoEnAlcance({ tipo: 'TODO' }, { nivel: 'UNIVERSIDAD' }), true);
    assert.equal(grupoEnAlcance({ tipo: 'TODO' }, { nivel: 'PREESCOLAR' }), true);
  });

  it('SIN_ASIGNAR no ve a nadie', () => {
    assert.equal(alumnoEnAlcance({ tipo: 'SIN_ASIGNAR' }, { nivel: 'PRIMARIA' }), false);
    assert.equal(grupoEnAlcance({ tipo: 'SIN_ASIGNAR' }, { nivel: 'PRIMARIA' }), false);
  });

  it('la dirección de primaria no ve a un universitario ni a uno de secundaria', () => {
    assert.equal(alumnoEnAlcance(PRIMARIA, { nivel: 'PRIMARIA' }), true);
    assert.equal(alumnoEnAlcance(PRIMARIA, { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }), false);
    assert.equal(alumnoEnAlcance(PRIMARIA, { nivel: 'SECUNDARIA' }), false);
  });

  it('la dirección de una carrera ve solo esa carrera, no otra ni K-12', () => {
    assert.equal(alumnoEnAlcance(ISC, { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }), true);
    assert.equal(alumnoEnAlcance(ISC, { nivel: 'UNIVERSIDAD', programaId: 'prog-lic' }), false);
    assert.equal(alumnoEnAlcance(ISC, { nivel: 'UNIVERSIDAD', programaId: null }), false);
    assert.equal(alumnoEnAlcance(ISC, { nivel: 'PRIMARIA' }), false);
  });

  it('nivel y carrera se suman', () => {
    const mixta: AlcanceDireccion = {
      tipo: 'RECORTADO',
      niveles: ['PRIMARIA'],
      programaIds: ['prog-isc'],
    };
    assert.equal(alumnoEnAlcance(mixta, { nivel: 'PRIMARIA' }), true);
    assert.equal(alumnoEnAlcance(mixta, { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }), true);
    assert.equal(alumnoEnAlcance(mixta, { nivel: 'UNIVERSIDAD', programaId: 'prog-lic' }), false);
  });

  it('los grupos siguen la misma regla', () => {
    assert.equal(grupoEnAlcance(PRIMARIA, { nivel: 'PRIMARIA' }), true);
    assert.equal(grupoEnAlcance(PRIMARIA, { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }), false);
    assert.equal(grupoEnAlcance(ISC, { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }), true);
  });
});

describe('mensajes', () => {
  it('el estado sin asignar dice qué hacer, en español llano', () => {
    assert.match(MENSAJE_DIRECCION_SIN_ALCANCE, /administración/i);
    assert.match(MENSAJE_DIRECCION_SIN_ALCANCE, /nivel o carrera/i);
  });
  it('el fuera de alcance no revela a quién pertenece el dato', () => {
    assert.doesNotMatch(MENSAJE_FUERA_DE_ALCANCE, /universidad|primaria|secundaria/i);
  });
});
