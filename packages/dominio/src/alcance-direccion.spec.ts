import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { AMBITO_DE_CAPACIDAD, CAPACIDADES, capacidadesDe, resolverNavegacion } from './acceso';
import {
  alcanceDeDireccion,
  alumnoEnAlcance,
  CAPACIDADES_DE_DINERO_DE_UNA_DIRECCION_SIN_ASIGNAR,
  CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA,
  DESTINOS_QUE_NO_VE_UNA_DIRECCION_RECORTADA,
  DESTINOS_QUE_NO_VE_UNA_DIRECCION_SIN_ASIGNAR,
  direccionConAlcance,
  direccionDeSoloLecturaDelDinero,
  direccionVeSoloUnaParte,
  dineroDeDireccion,
  grupoEnAlcance,
  MENSAJE_CUENTA_DE_TODO_EL_PLANTEL,
  MENSAJE_DINERO_SOLO_DE_ADMINISTRACION,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL,
  navegacionDeDireccion,
  puedeCambiarPeriodosDelCiclo,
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

/**
 * Decisión de Adam, 05-12-2026: la dirección con nivel o carrera ve en Cobranza solo los adeudos y la morosidad
 * de su recorte, en lectura. Y nadie ve un módulo que luego le contesta 403: lo que no puede usar tampoco se le
 * ofrece en el menú, los atajos, la portada ni `/me/navegacion`.
 */
describe('el dinero de una dirección recortada es de solo lectura', () => {
  const navDeDireccion = () =>
    resolverNavegacion({ id: 'u1', email: 'dir@x.mx', rol: 'DIRECTOR', tenantId: 't1' });

  it('quién se reduce a leer: solo una DIRECTOR con nivel, carrera o sin asignar', () => {
    assert.equal(direccionDeSoloLecturaDelDinero('DIRECTOR', 'RECORTADO'), true);
    assert.equal(direccionDeSoloLecturaDelDinero('DIRECTOR', 'SIN_ASIGNAR'), true);
    assert.equal(direccionDeSoloLecturaDelDinero('DIRECTOR', 'TODO'), false);
    // La API no manda el alcance a quien no es dirección de verdad: sin dato no se esconde nada.
    assert.equal(direccionDeSoloLecturaDelDinero('DIRECTOR', undefined), false);
    assert.equal(direccionDeSoloLecturaDelDinero('DIRECTOR', null), false);
    for (const rol of ['ADMIN', 'RECTOR', 'CAJA', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN'] as const) {
      assert.equal(direccionDeSoloLecturaDelDinero(rol, 'RECORTADO'), false, rol);
    }
  });

  it('lo que pierde es lo que escribe o configura dinero; lee cargos pero no colegiaturas', () => {
    const base = capacidadesDe('DIRECTOR');
    const recortada = dineroDeDireccion(base, 'DIRECTOR', 'RECORTADO');
    for (const c of CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA) {
      assert.equal(recortada[c], false, c);
    }
    assert.equal(recortada.puedeVerCargos, true, 'lee los adeudos de su recorte');
    for (const c of CAPACIDADES) {
      if ((CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA as readonly string[]).includes(c)) continue;
      assert.equal(recortada[c], base[c], `${c} no se toca`);
    }
    assert.equal(base.puedeCondonar, true, 'no muta la original');
  });

  it('sin nivel ni carrera asignados tampoco lee cargos: la API le contestaría el 403 de «pide tu nivel»', () => {
    const sin = dineroDeDireccion(capacidadesDe('DIRECTOR'), 'DIRECTOR', 'SIN_ASIGNAR');
    for (const c of CAPACIDADES_DE_DINERO_DE_UNA_DIRECCION_SIN_ASIGNAR) assert.equal(sin[c], false, c);
    assert.equal(sin.puedeVerCargos, false);
  });

  it('las capacidades de dinero que la dirección tiene se clasifican a propósito: se apagan o se conservan', () => {
    // Si mañana nace una capacidad de dinero, esta prueba obliga a decidir si una dirección recortada la conserva.
    const conservadas = ['puedeVerCargos'];
    const delDinero = CAPACIDADES.filter(
      (c) => AMBITO_DE_CAPACIDAD[c].includes('dinero') && c !== 'puedeListarCiclos',
    ).filter((c) => capacidadesDe('DIRECTOR')[c]);
    assert.deepEqual(
      [...delDinero].sort(),
      [...CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA, ...conservadas].sort(),
    );
  });

  it('la navegación recortada pierde Colegiaturas, conserva Cobranza y todo lo demás', () => {
    const entera = navDeDireccion();
    for (const clave of ['cobranza', 'colegiaturas']) {
      assert.ok(entera.destinos.some((d) => d.clave === clave), `${clave} existía para la dirección`);
    }
    const nav = navegacionDeDireccion(entera, 'RECORTADO');
    for (const clave of DESTINOS_QUE_NO_VE_UNA_DIRECCION_RECORTADA) {
      assert.ok(!nav.destinos.some((d) => d.clave === clave), `${clave} fuera del menú`);
      assert.ok(!nav.destacados.includes(clave), `${clave} fuera de la barra`);
    }
    assert.ok(nav.destinos.some((d) => d.clave === 'cobranza'), 'Cobranza se queda: es su lectura de adeudos');
    assert.ok(nav.destinos.some((d) => d.clave === 'alumnos'));
    for (const c of CAPACIDADES_DE_DINERO_QUE_NO_TIENE_UNA_DIRECCION_RECORTADA) {
      assert.equal(nav.capacidades[c], false, c);
    }
    assert.equal(nav.capacidades.puedeVerCargos, true);
    assert.equal(nav.destacados.length, entera.destacados.length, 'la barra se completa con otro destino');
    assert.ok(nav.destinos.some((d) => d.clave === nav.inicio), 'el inicio sigue en el menú');
    for (const g of nav.grupos) {
      assert.ok(nav.destinos.some((d) => d.grupo === g.clave), `grupo ${g.clave} no queda vacío`);
    }
  });

  it('sin alcance asignado tampoco se le ofrece Cobranza', () => {
    const nav = navegacionDeDireccion(navDeDireccion(), 'SIN_ASIGNAR');
    for (const clave of DESTINOS_QUE_NO_VE_UNA_DIRECCION_SIN_ASIGNAR) {
      assert.ok(!nav.destinos.some((d) => d.clave === clave), clave);
      assert.ok(!nav.destacados.includes(clave), clave);
    }
    assert.equal(nav.capacidades.puedeVerCargos, false);
    assert.ok(nav.destinos.length > 0 && nav.destacados.length > 0);
  });

  it('una dirección con todo el plantel, o cualquier otro papel, recibe la misma respuesta', () => {
    const entera = navDeDireccion();
    assert.equal(navegacionDeDireccion(entera, 'TODO'), entera);
    assert.equal(navegacionDeDireccion(entera, undefined), entera);
    for (const rol of ['ADMIN', 'RECTOR', 'CAJA'] as const) {
      const nav = resolverNavegacion({ id: 'u', email: 'a@x.mx', rol, tenantId: 't1' });
      assert.equal(navegacionDeDireccion(nav, 'RECORTADO'), nav, rol);
    }
    const permisos = capacidadesDe('ADMIN');
    assert.equal(dineroDeDireccion(permisos, 'ADMIN', 'RECORTADO'), permisos);
  });

  it('el mensaje dice qué sí ve y quién atiende lo demás', () => {
    assert.match(MENSAJE_DINERO_SOLO_DE_ADMINISTRACION, /adeudos de su nivel o carrera/i);
    assert.match(MENSAJE_DINERO_SOLO_DE_ADMINISTRACION, /administración/i);
  });
});

describe('lo que alcanza a todo el plantel: periodos del ciclo e invitaciones', () => {
  it('solo una dirección de verdad con nivel o carrera (o sin asignar) ve una parte del plantel', () => {
    assert.equal(direccionVeSoloUnaParte('DIRECTOR', 'RECORTADO'), true);
    assert.equal(direccionVeSoloUnaParte('DIRECTOR', 'SIN_ASIGNAR'), true);
    assert.equal(direccionVeSoloUnaParte('DIRECTOR', 'TODO'), false);
    assert.equal(direccionVeSoloUnaParte('DIRECTOR', undefined), false);
    for (const rol of ['ADMIN', 'RECTOR', 'CAJA', 'DOCENTE', 'SUPER_ADMIN']) {
      assert.equal(direccionVeSoloUnaParte(rol, 'RECORTADO'), false, rol);
    }
  });

  it('el dinero y los periodos comparten la misma definición de «dirección recortada»', () => {
    for (const tipo of ['TODO', 'RECORTADO', 'SIN_ASIGNAR', undefined, null] as const) {
      for (const rol of ['DIRECTOR', 'ADMIN', 'RECTOR', undefined]) {
        assert.equal(direccionDeSoloLecturaDelDinero(rol, tipo), direccionVeSoloUnaParte(rol, tipo));
      }
    }
  });

  it('los periodos los cambia administración y la dirección que ve todo; no la de un nivel o carrera', () => {
    assert.equal(puedeCambiarPeriodosDelCiclo('ADMIN', undefined), true);
    assert.equal(puedeCambiarPeriodosDelCiclo('SUPER_ADMIN', undefined), true);
    assert.equal(puedeCambiarPeriodosDelCiclo('DIRECTOR', 'TODO'), true);
    assert.equal(puedeCambiarPeriodosDelCiclo('DIRECTOR', 'RECORTADO'), false);
    assert.equal(puedeCambiarPeriodosDelCiclo('DIRECTOR', 'SIN_ASIGNAR'), false);
    for (const rol of ['DOCENTE', 'TUTOR', 'ALUMNO', 'CAJA', undefined]) {
      assert.equal(puedeCambiarPeriodosDelCiclo(rol, 'TODO'), false, String(rol));
    }
  });

  it('los textos dicen quién sí lo hace', () => {
    assert.match(MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL, /administración y rectoría/i);
    assert.match(MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL, /consulta/i);
    assert.match(MENSAJE_CUENTA_DE_TODO_EL_PLANTEL, /administración o rectoría/i);
    assert.match(MENSAJE_CUENTA_DE_TODO_EL_PLANTEL, /familias, los alumnos y los maestros/i);
  });
});
