/**
 * Las tareas que vienen, comprobado.
 *
 * Lo que esta función no puede hacer, y por lo que existe: decirle a una
 * familia que su hijo entregó. `tarea._count.entregas` cuenta las entregas del
 * GRUPO, no las del alumno, y el portal no tiene forma de saber lo segundo. La
 * pantalla solo enseña qué toca y cuándo.
 *
 * Lo demás son fronteras de fecha: la ventana de tres semanas por los dos
 * extremos, la tarea sin fecha de entrega y la que ya venció.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { CursoConTareas, HijoPortalFamilia } from '@escuela/dominio';

import { tareasProximas } from './tareas';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

const AHORA = new Date('2026-09-30T15:00:00Z');
const DIA = 86_400_000;

/** Un instante desplazado `dias` respecto del «ahora» de las pruebas. */
const enDias = (dias: number): string => new Date(AHORA.getTime() + dias * DIA).toISOString();

function curso(d: {
  nombre?: string;
  grupoId?: string;
  grupoNombre?: string;
  tareas?: Array<{ id?: string; titulo?: string; venceEn: string | null }>;
}): CursoConTareas {
  return {
    id: `cur-${d.grupoId ?? 'g-1'}-${d.nombre ?? 'x'}`,
    nombre: d.nombre ?? 'Matemáticas',
    grupoId: d.grupoId ?? 'g-1',
    grupo: { id: d.grupoId ?? 'g-1', nombre: d.grupoNombre ?? '3o Primaria B' },
    tareas: (d.tareas ?? []).map((t, i) => ({
      id: t.id ?? `tar-${i}`,
      titulo: t.titulo ?? `Tarea ${i}`,
      venceEn: t.venceEn,
      _count: { entregas: 17, comentarios: 0 },
    })),
    materiales: [],
    _count: { materiales: 0, tareas: (d.tareas ?? []).length },
  } as unknown as CursoConTareas;
}

function hijo(nombre: string, grupoId: string | null): HijoPortalFamilia {
  return {
    id: `alu-${nombre}`,
    persona: { id: `per-${nombre}`, nombre },
    grupo: grupoId === null ? null : { id: grupoId, nombre: `Grupo ${grupoId}` },
    tutores: [],
  } as unknown as HijoPortalFamilia;
}

/* ══════════════════════════════════════════════════════════════════════════
   Qué entra en la lista y qué no
   ══════════════════════════════════════════════════════════════════════════ */

test('sin cursos, el portal enseña una lista vacía y no un error', () => {
  assert.deepEqual(tareasProximas([], [], { ahora: AHORA }), []);
});

test('un curso sin tareas no aporta nada a la lista', () => {
  assert.deepEqual(tareasProximas([curso({ tareas: [] })], [], { ahora: AHORA }), []);
});

test('una tarea sin fecha de entrega no se cuela como si venciera hoy', () => {
  const lista = tareasProximas([curso({ tareas: [{ venceEn: null }] })], [], { ahora: AHORA });
  assert.deepEqual(lista, []);
});

test('una tarea que venció ayer ya no es «lo que viene»', () => {
  const lista = tareasProximas([curso({ tareas: [{ venceEn: enDias(-1) }] })], [], { ahora: AHORA });
  assert.deepEqual(lista, []);
});

test('una tarea de dentro de un mes no llena la lista de esta semana', () => {
  // La ventana por omisión son 21 días. El temario de todo el bimestre no es
  // lo que un papá abre el portal a mirar.
  const lista = tareasProximas([curso({ tareas: [{ venceEn: enDias(30) }] })], [], { ahora: AHORA });
  assert.deepEqual(lista, []);
});

test('la tarea que vence justo en el último día de la ventana sí entra', () => {
  // La frontera exacta de los 21 días. Dejarla fuera esconde precisamente la
  // que más margen necesita.
  const lista = tareasProximas([curso({ tareas: [{ venceEn: enDias(21) }] })], [], { ahora: AHORA });
  assert.equal(lista.length, 1);
});

test('la tarea que vence un minuto después de la ventana se queda fuera', () => {
  const justoDespues = new Date(AHORA.getTime() + 21 * DIA + 60_000).toISOString();
  const lista = tareasProximas([curso({ tareas: [{ venceEn: justoDespues }] })], [], { ahora: AHORA });
  assert.deepEqual(lista, []);
});

test('la tarea que vence en este mismo instante todavía cuenta como pendiente', () => {
  const lista = tareasProximas([curso({ tareas: [{ venceEn: enDias(0) }] })], [], { ahora: AHORA });
  assert.equal(lista.length, 1);
});

test('la ventana se puede estrechar para enseñar solo esta semana', () => {
  const cursos = [curso({ tareas: [{ venceEn: enDias(3) }, { venceEn: enDias(14) }] })];
  assert.equal(tareasProximas(cursos, [], { ahora: AHORA, dias: 7 }).length, 1);
  assert.equal(tareasProximas(cursos, [], { ahora: AHORA }).length, 2);
});

/* ══════════════════════════════════════════════════════════════════════════
   Cómo se ordenan y cuántas se enseñan
   ══════════════════════════════════════════════════════════════════════════ */

test('lo que vence antes se enseña antes, aunque llegue de otro curso', () => {
  const lista = tareasProximas(
    [
      curso({ nombre: 'Historia', tareas: [{ id: 'tarde', venceEn: enDias(10) }] }),
      curso({ nombre: 'Matemáticas', tareas: [{ id: 'pronto', venceEn: enDias(2) }] }),
    ],
    [],
    { ahora: AHORA },
  );
  assert.deepEqual(
    lista.map((t) => t.id),
    ['pronto', 'tarde'],
  );
});

test('con quince tareas por delante se enseñan las cinco más urgentes, no las cinco primeras', () => {
  const tareas = Array.from({ length: 15 }, (_, i) => ({
    id: `t${i}`,
    venceEn: enDias(20 - i),
  }));
  const lista = tareasProximas([curso({ tareas })], [], { ahora: AHORA });
  assert.equal(lista.length, 5);
  assert.deepEqual(
    lista.map((t) => t.id),
    ['t14', 't13', 't12', 't11', 't10'],
  );
});

test('el límite se puede subir cuando hay sitio en pantalla', () => {
  const tareas = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, venceEn: enDias(i + 1) }));
  assert.equal(tareasProximas([curso({ tareas })], [], { ahora: AHORA, limite: 8 }).length, 8);
});

/* ══════════════════════════════════════════════════════════════════════════
   De qué hijo es cada tarea
   ══════════════════════════════════════════════════════════════════════════ */

test('con dos hijos en distintos grupos, cada tarea dice de quién es', () => {
  // Sin esto la lista es un montón de deberes sin dueño, y con dos hijos no se
  // entiende quién tiene que hacer qué.
  const lista = tareasProximas(
    [
      curso({ nombre: 'Álgebra', grupoId: 'g-mayor', tareas: [{ venceEn: enDias(1) }] }),
      curso({ nombre: 'Lectura', grupoId: 'g-menor', tareas: [{ venceEn: enDias(2) }] }),
    ],
    [hijo('Sofía', 'g-mayor'), hijo('Mateo', 'g-menor')],
    { ahora: AHORA },
  );
  assert.deepEqual(
    lista.map((t) => `${t.hijo}: ${t.curso}`),
    ['Sofía: Álgebra', 'Mateo: Lectura'],
  );
});

test('si el grupo no es de ninguno de los hijos, se nombra el grupo y no se inventa un niño', () => {
  const lista = tareasProximas(
    [curso({ grupoId: 'g-ajeno', grupoNombre: '5o Primaria A', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Sofía', 'g-mayor')],
    { ahora: AHORA },
  );
  assert.equal(lista[0]!.hijo, '5o Primaria A');
});

test('sin hijos ni nombre de grupo, la tarea se atribuye a «tu hijo» y no a «undefined»', () => {
  const sinGrupo = {
    ...curso({ tareas: [{ venceEn: enDias(1) }] }),
    grupo: undefined,
  } as unknown as CursoConTareas;
  const lista = tareasProximas([sinGrupo], [], { ahora: AHORA });
  assert.equal(lista[0]!.hijo, 'tu hijo');
});

test('con gemelos en el mismo grupo se nombra a uno, no se duplica la tarea', () => {
  const lista = tareasProximas(
    [curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1'), hijo('Luis', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(lista.length, 1, 'una tarea del grupo es una tarea, no dos');
  assert.equal(lista[0]!.hijo, 'Ana', 'se queda el primero de la lista de hijos');
});

test('un hijo sin grupo asignado no rompe la lista de los demás', () => {
  const lista = tareasProximas(
    [curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Sin grupo', null), hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(lista[0]!.hijo, 'Ana');
});

/* ══════════════════════════════════════════════════════════════════════════
   Lo que la lista NO puede decir
   ══════════════════════════════════════════════════════════════════════════ */

test('la tarea que se enseña no afirma nada sobre si el niño ya la entregó', () => {
  // `_count.entregas` son las entregas del GRUPO. Publicarlo como si fuera del
  // alumno le diría a una madre que su hijo entregó cuando entregaron sus
  // compañeros. Mientras la API no mande las entregas del alumno, este objeto
  // no puede tener un campo de entrega.
  const [tarea] = tareasProximas([curso({ tareas: [{ venceEn: enDias(1) }] })], [], { ahora: AHORA });
  assert.deepEqual(Object.keys(tarea!).sort(), ['curso', 'hijo', 'id', 'titulo', 'venceEn']);
});
