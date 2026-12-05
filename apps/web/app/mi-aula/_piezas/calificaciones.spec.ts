import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  ASPECTO_DE_ESTADO,
  coincideConFiltro,
  contarPorEstado,
  enlaceDeTarea,
  FRASE_DE_FILTRO,
  type FiltroDeTareas,
  promedioDeMaterias,
} from './calificaciones';
import type { EstadoDeMiTarea } from '../../../lib/api';

describe('promedioDeMaterias', () => {
  it('promedia solo las materias con nota, a un decimal (igual que «Mis clases»)', () => {
    assert.equal(promedioDeMaterias([{ total: 90 }, { total: 85.5 }, { total: null }]), 87.8);
    assert.equal(promedioDeMaterias([{ total: 80 }]), 80);
  });
  it('sin ninguna nota no hay promedio, no un cero', () => {
    assert.equal(promedioDeMaterias([]), null);
    assert.equal(promedioDeMaterias([{ total: null }]), null);
  });
});

describe('contarPorEstado', () => {
  it('cuenta las tareas de todas las materias por su estado', () => {
    const c = contarPorEstado([
      { tareas: [{ estado: 'CALIFICADA' }, { estado: 'POR_CALIFICAR' }] },
      { tareas: [{ estado: 'CALIFICADA' }, { estado: 'SIN_ENTREGAR' }] },
    ]);
    assert.equal(c.CALIFICADA, 2);
    assert.equal(c.POR_CALIFICAR, 1);
    assert.equal(c.SIN_ENTREGAR, 1);
    assert.equal(c.DEVUELTA, 0);
  });
});

describe('coincideConFiltro', () => {
  const materias: Array<{ tareas: Array<{ estado: EstadoDeMiTarea }> }> = [
    { tareas: [{ estado: 'CALIFICADA' }, { estado: 'POR_CALIFICAR' }, { estado: 'DEVUELTA' }] },
    { tareas: [{ estado: 'CALIFICADA' }, { estado: 'SIN_ENTREGAR' }, { estado: 'EXENTA' }] },
  ];
  const cuantas = (f: FiltroDeTareas) =>
    materias.flatMap((m) => m.tareas).filter((t) => coincideConFiltro(t.estado, f)).length;

  it('sin filtro deja pasar todo', () => {
    assert.equal(cuantas('TODAS'), 6);
  });
  it('la lista que abre cada cifra tiene exactamente las tareas que la cifra cuenta', () => {
    const c = contarPorEstado(materias);
    assert.equal(cuantas('CALIFICADA'), c.CALIFICADA);
    assert.equal(cuantas('POR_CALIFICAR'), c.POR_CALIFICAR + c.DEVUELTA);
    assert.equal(cuantas('SIN_ENTREGAR'), c.SIN_ENTREGAR);
  });
  it('una tarea exenta o pendiente no cae en ningún filtro de estado', () => {
    for (const f of ['CALIFICADA', 'POR_CALIFICAR', 'SIN_ENTREGAR'] as const) {
      assert.equal(coincideConFiltro('EXENTA', f), false, f);
      assert.equal(coincideConFiltro('PENDIENTE', f), false, f);
    }
  });
  it('cada filtro tiene su frase en español, sin el nombre del enum', () => {
    for (const [clave, frase] of Object.entries(FRASE_DE_FILTRO)) {
      assert.ok(frase.length > 3, clave);
      assert.doesNotMatch(frase, /_/, clave);
    }
  });
});

describe('enlaceDeTarea y aspecto', () => {
  it('abre la tarea exacta del aula', () => {
    assert.equal(enlaceDeTarea('c 1', 't&2'), '/aula?curso=c%201&tarea=t%262');
  });
  it('todo estado tiene su etiqueta en español, sin el nombre del enum', () => {
    for (const [clave, a] of Object.entries(ASPECTO_DE_ESTADO)) {
      assert.ok(a.etiqueta.length > 3, clave);
      assert.doesNotMatch(a.etiqueta, /_/, clave);
    }
  });
});
