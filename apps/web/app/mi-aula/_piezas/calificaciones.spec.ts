import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  ASPECTO_DE_ESTADO,
  contarPorEstado,
  enlaceDeTarea,
  promedioDeMaterias,
} from './calificaciones';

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
