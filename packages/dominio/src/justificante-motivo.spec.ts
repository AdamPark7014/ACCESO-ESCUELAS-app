import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CATEGORIAS_JUSTIFICANTE, ROLES_USUARIO, type RolUsuario } from './enums';
import {
  AYUDAS_CATEGORIA_JUSTIFICANTE,
  ETIQUETAS_CATEGORIA_JUSTIFICANTE,
  NOTA_JUSTIFICANTE_MAX,
  esCategoriaDeJustificante,
  etiquetaDeCategoriaDeJustificante,
  motivoDeJustificante,
  puedeVerMotivoDeJustificante,
} from './justificante-motivo';

describe('el motivo de un justificante: categoría cerrada y nota reservada', () => {
  it('toda categoría tiene etiqueta y ayuda, y ninguna etiqueta se repite', () => {
    for (const c of CATEGORIAS_JUSTIFICANTE) {
      assert.ok(ETIQUETAS_CATEGORIA_JUSTIFICANTE[c], c);
      assert.ok(AYUDAS_CATEGORIA_JUSTIFICANTE[c], c);
    }
    const etiquetas = CATEGORIAS_JUSTIFICANTE.map((c) => ETIQUETAS_CATEGORIA_JUSTIFICANTE[c]);
    assert.equal(new Set(etiquetas).size, etiquetas.length);
  });

  it('solo las tres categorías cuentan; la etiqueta de una que no se conoce es «Otro motivo»', () => {
    assert.deepEqual([...CATEGORIAS_JUSTIFICANTE], ['ENFERMEDAD', 'CITA_MEDICA', 'OTRO']);
    assert.equal(esCategoriaDeJustificante('ENFERMEDAD'), true);
    assert.equal(esCategoriaDeJustificante('enfermedad'), false);
    assert.equal(esCategoriaDeJustificante(undefined), false);
    assert.equal(etiquetaDeCategoriaDeJustificante('CITA_MEDICA'), 'Cita médica');
    assert.equal(etiquetaDeCategoriaDeJustificante('VIAJE'), 'Otro motivo');
    assert.equal(etiquetaDeCategoriaDeJustificante(null), 'Otro motivo');
  });

  it('enfermedad y cita médica no necesitan nota; la nota, si va, se limpia', () => {
    assert.deepEqual(motivoDeJustificante({ categoria: 'ENFERMEDAD' }), { ok: true, categoria: 'ENFERMEDAD', nota: null });
    assert.deepEqual(motivoDeJustificante({ categoria: 'CITA_MEDICA', nota: '   ' }), {
      ok: true,
      categoria: 'CITA_MEDICA',
      nota: null,
    });
    assert.deepEqual(motivoDeJustificante({ categoria: 'ENFERMEDAD', nota: '  varicela  ' }), {
      ok: true,
      categoria: 'ENFERMEDAD',
      nota: 'varicela',
    });
  });

  it('«Otro motivo» sin nota no dice nada: se pide la nota', () => {
    for (const nota of [undefined, '', '   ']) {
      const r = motivoDeJustificante({ categoria: 'OTRO', nota });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error, 'NOTA_REQUERIDA');
    }
    assert.deepEqual(motivoDeJustificante({ categoria: 'OTRO', nota: 'Viaje familiar' }), {
      ok: true,
      categoria: 'OTRO',
      nota: 'Viaje familiar',
    });
  });

  it('una categoría inventada se niega, aunque traiga el motivo de antes', () => {
    const r = motivoDeJustificante({ categoria: 'VIAJE', motivo: 'Viaje' });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, 'CATEGORIA_INVALIDA');
  });

  it('la nota tiene tope', () => {
    const justa = 'a'.repeat(NOTA_JUSTIFICANTE_MAX);
    assert.equal(motivoDeJustificante({ categoria: 'OTRO', nota: justa }).ok, true);
    const r = motivoDeJustificante({ categoria: 'OTRO', nota: `${justa}a` });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, 'NOTA_MUY_LARGA');
  });

  it('un cliente que aún manda `motivo` sigue funcionando: su texto pasa a la nota con la categoría OTRO', () => {
    assert.deepEqual(motivoDeJustificante({ motivo: '  Incapacidad médica, varicela ' }), {
      ok: true,
      categoria: 'OTRO',
      nota: 'Incapacidad médica, varicela',
    });
    const largo = motivoDeJustificante({ motivo: 'a'.repeat(NOTA_JUSTIFICANTE_MAX + 1) });
    assert.equal(largo.ok, false);
  });

  it('con categoría y motivo a la vez manda la categoría: el texto de antes no se cuela a la nota', () => {
    assert.deepEqual(motivoDeJustificante({ categoria: 'ENFERMEDAD', motivo: 'varicela' }), {
      ok: true,
      categoria: 'ENFERMEDAD',
      nota: null,
    });
  });

  it('sin nada se pide elegir el motivo', () => {
    for (const entrada of [{}, { motivo: '   ' }, { categoria: '', nota: '' }, { categoria: null }]) {
      const r = motivoDeJustificante(entrada);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error, 'MOTIVO_REQUERIDO');
    }
  });
});

describe('puedeVerMotivoDeJustificante — la categoría y la nota son dato de salud de un menor', () => {
  const ALUMNO = 'al-1';

  it('lo ven administración, prefectura, control escolar y la familia; ningún otro de los 14 roles', () => {
    const ven: RolUsuario[] = ['ADMIN', 'PREFECTO', 'CONTROL_ESCOLAR', 'TUTOR'];
    for (const rol of ROLES_USUARIO) {
      assert.equal(
        puedeVerMotivoDeJustificante({ rol }, ALUMNO),
        ven.includes(rol),
        `${rol} ${ven.includes(rol) ? 'debe' : 'no debe'} ver el motivo`,
      );
    }
  });

  it('manda el rol real: entrar «como» dirección no da el permiso de la dirección, pero tampoco quita el propio', () => {
    // Rectoría, orientación, dirección académica y caja entran como dirección y siguen sin verlo.
    for (const real of ['RECTOR', 'ORIENTADOR', 'DIRECTOR_ACADEMICO', 'CAJA'] as const) {
      assert.equal(puedeVerMotivoDeJustificante({ rol: 'DIRECTOR', rolReal: real }, ALUMNO), false, real);
    }
    // Prefectura y control escolar entran como dirección u operación y lo conservan.
    for (const real of ['PREFECTO', 'CONTROL_ESCOLAR'] as const) {
      assert.equal(puedeVerMotivoDeJustificante({ rol: 'DIRECTOR', rolReal: real }, ALUMNO), true, real);
    }
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'OPERADOR', rolReal: 'PREFECTO' }, ALUMNO), true);
    // Un `rolReal` nulo (la cuenta entró con su propio rol) usa el rol.
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'ADMIN', rolReal: null }, ALUMNO), true);
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'DIRECTOR', rolReal: null }, ALUMNO), false);
  });

  it('el alumno con cuenta solo ve el suyo', () => {
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'ALUMNO', alumnoId: ALUMNO }, ALUMNO), true);
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'ALUMNO', alumnoId: ALUMNO }, 'al-2'), false);
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'ALUMNO', alumnoId: null }, ALUMNO), false);
    assert.equal(puedeVerMotivoDeJustificante({ rol: 'ALUMNO', alumnoId: ALUMNO }), false);
  });
});
