/**
 * Las tareas que vienen, comprobado.
 *
 * Dos cosas cambiaron aquí y las expectativas viejas con ellas; están marcadas
 * una por una donde toca:
 *
 * 1. **El recorte ya no es de la familia, es de cada hijo.** `tareasProximas`
 *    devuelve ahora la ventana entera sin cortar y `tareasPorHijo` es quien
 *    recorta, cuenta lo que deja fuera y no esconde al hijo que no tiene nada.
 * 2. **Ya se puede decir si el niño entregó**, con un tercer valor: `null` es
 *    «no lo sé». `tarea._count.entregas` sigue sin servir para esto —es del
 *    GRUPO— y el dato bueno viene de abrir el curso.
 *
 * Lo demás son fronteras de fecha: la ventana de tres semanas por los dos
 * extremos, la tarea sin fecha de entrega y la que ya venció.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { CursoConTareas, HijoPortalFamilia } from '@escuela/dominio';

import { cursosPorConsultar, tareasPorHijo, tareasProximas } from './tareas';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

const AHORA = new Date('2026-09-30T15:00:00Z');
const DIA = 86_400_000;

/** Un instante desplazado `dias` respecto del «ahora» de las pruebas. */
const enDias = (dias: number): string => new Date(AHORA.getTime() + dias * DIA).toISOString();

function curso(d: {
  id?: string;
  nombre?: string;
  grupoId?: string;
  grupoNombre?: string;
  tareas?: Array<{ id?: string; titulo?: string; venceEn: string | null }>;
}): CursoConTareas {
  return {
    id: d.id ?? `cur-${d.grupoId ?? 'g-1'}-${d.nombre ?? 'x'}`,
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
   Cómo se ordenan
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

test('con quince tareas por delante la lista plana ya no recorta nada', () => {
  // EXPECTATIVA CAMBIADA A PROPÓSITO. Antes esto afirmaba `length === 5`,
  // porque `tareasProximas` cortaba a cinco para TODA la familia. Ese corte
  // era el defecto: con tres hijos, el de secundaria se comía las cinco y los
  // otros dos desaparecían de la pantalla sin que nada lo dijera. El recorte
  // se mudó a `tareasPorHijo`, que además cuenta lo que deja fuera; aquí se
  // comprueba lo contrario que antes: que no se pierde ninguna por el camino.
  const tareas = Array.from({ length: 15 }, (_, i) => ({
    id: `t${i}`,
    venceEn: enDias(20 - i),
  }));
  const lista = tareasProximas([curso({ tareas })], [], { ahora: AHORA });
  assert.equal(lista.length, 15);
  assert.deepEqual(
    lista.slice(0, 3).map((t) => t.id),
    ['t14', 't13', 't12'],
    'y siguen viniendo de la más urgente a la menos',
  );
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
  assert.equal(lista[0]!.hijoId, null, 'y sin id, porque no es de ningún hijo suyo');
});

test('sin hijos ni nombre de grupo, la tarea se atribuye a «tu hijo» y no a «undefined»', () => {
  const sinGrupo = {
    ...curso({ tareas: [{ venceEn: enDias(1) }] }),
    grupo: undefined,
  } as unknown as CursoConTareas;
  const lista = tareasProximas([sinGrupo], [], { ahora: AHORA });
  assert.equal(lista[0]!.hijo, 'tu hijo');
});

test('con gemelos en el mismo grupo la tarea sale en el renglón de cada uno', () => {
  // EXPECTATIVA CAMBIADA A PROPÓSITO. Antes esto afirmaba `length === 1` y que
  // «se queda el primero de la lista de hijos»: una tarea del grupo era una
  // tarea. Eso valía cuando la lista era plana y de la familia entera. Ahora
  // que la pantalla es por hijo, quedarse con uno obliga a elegir a cuál de
  // los dos mentirle: Ana puede haber entregado y Luis no, y el renglón de
  // Luis saldría vacío como si no tuviera nada que hacer.
  const lista = tareasProximas(
    [curso({ grupoId: 'g-1', tareas: [{ id: 'tar-1', venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1'), hijo('Luis', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(lista.length, 2);
  assert.deepEqual(
    lista.map((t) => t.hijo),
    ['Ana', 'Luis'],
  );
  assert.deepEqual(
    lista.map((t) => t.id),
    ['tar-1', 'tar-1'],
    'es la misma tarea, no dos tareas distintas',
  );
});

test('un hijo sin grupo asignado no rompe la lista de los demás', () => {
  const lista = tareasProximas(
    [curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Sin grupo', null), hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(lista.length, 1);
  assert.equal(lista[0]!.hijo, 'Ana');
});

/* ══════════════════════════════════════════════════════════════════════════
   Si la entregó: sí, no, o no lo sé
   ══════════════════════════════════════════════════════════════════════════ */

test('sin haber abierto ningún curso, no se afirma nada sobre la entrega', () => {
  const [t] = tareasProximas(
    [curso({ id: 'cur-1', grupoId: 'g-1', tareas: [{ id: 'tar-1', venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(t!.entregada, null);
});

test('con el curso abierto, la entrega del hijo se dice y la del compañero no cuenta', () => {
  const lista = tareasProximas(
    [curso({ id: 'cur-1', grupoId: 'g-1', tareas: [{ id: 'tar-1', venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1'), hijo('Luis', 'g-1')],
    {
      ahora: AHORA,
      entregas: {
        cursosConsultados: new Set(['cur-1']),
        // Solo Ana entregó. El día que esto mire la entrega de otro niño, el
        // portal le estará diciendo a la madre de Luis que su hijo entregó.
        entregadas: new Set(['alu-Ana:tar-1']),
      },
    },
  );
  assert.deepEqual(
    lista.map((t) => [t.hijo, t.entregada]),
    [
      ['Ana', true],
      ['Luis', false],
    ],
  );
});

test('un curso que no se pudo abrir deja sus tareas en «no lo sé», nunca en «no entregada»', () => {
  // La diferencia entre `null` y `false` es una discusión en casa: la primera
  // no dice nada, la segunda acusa. Si el curso no se consultó —falló, o cayó
  // fuera del tope de peticiones— la respuesta correcta es callarse.
  const lista = tareasProximas(
    [
      curso({ id: 'abierto', grupoId: 'g-1', tareas: [{ id: 'ta', venceEn: enDias(1) }] }),
      curso({ id: 'cerrado', grupoId: 'g-1', tareas: [{ id: 'tb', venceEn: enDias(2) }] }),
    ],
    [hijo('Ana', 'g-1')],
    {
      ahora: AHORA,
      entregas: { cursosConsultados: new Set(['abierto']), entregadas: new Set() },
    },
  );
  assert.deepEqual(
    lista.map((t) => [t.cursoId, t.entregada]),
    [
      ['abierto', false],
      ['cerrado', null],
    ],
  );
});

test('una tarea de un grupo ajeno no puede tener veredicto de entrega', () => {
  // Sin `hijoId` no hay a quién mirarle la entrega, y la clave «null:tar» no
  // existe en ningún sitio. Se queda en «no lo sé» y no en «no entregada».
  const lista = tareasProximas(
    [curso({ id: 'cur-1', grupoId: 'g-ajeno', tareas: [{ id: 'tar-1', venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA, entregas: { cursosConsultados: new Set(['cur-1']), entregadas: new Set() } },
  );
  assert.equal(lista[0]!.entregada, null);
});

test('la tarea que se enseña lleva exactamente los campos que la pantalla puede pintar', () => {
  // EXPECTATIVA CAMBIADA A PROPÓSITO. Antes esta prueba afirmaba que el objeto
  // NO podía tener un campo de entrega, porque el único dato disponible era
  // `_count.entregas`, que es del GRUPO. Sigue siendo verdad que ese contador
  // no sirve; lo que cambió es que ahora hay otra fuente —las `Entrega` con su
  // `alumnoId` que trae `GET /cursos/:id`— y por eso el campo existe, con tres
  // valores y no dos. `cursoId` y `hijoId` se añaden para poder pedir ese
  // detalle y para agrupar por hijo.
  const [tarea] = tareasProximas([curso({ tareas: [{ venceEn: enDias(1) }] })], [], { ahora: AHORA });
  assert.deepEqual(Object.keys(tarea!).sort(), [
    'curso',
    'cursoId',
    'entregada',
    'hijo',
    'hijoId',
    'id',
    'titulo',
    'venceEn',
  ]);
});

/* ══════════════════════════════════════════════════════════════════════════
   El recorte, que ahora es por hijo
   ══════════════════════════════════════════════════════════════════════════ */

test('con tres hijos, el de secundaria ya no se come la lista de los otros dos', () => {
  // El defecto entero, en una prueba. Con el recorte viejo de cinco para toda
  // la familia, las seis tareas de Mateo llenaban la pantalla y ni Sofía ni
  // Ana aparecían: el papá leía que sus otras dos hijas no tenían nada.
  const cursos = [
    curso({
      id: 'c-sec',
      grupoId: 'g-sec',
      tareas: Array.from({ length: 6 }, (_, i) => ({ id: `sec${i}`, venceEn: enDias(i + 1) })),
    }),
    curso({ id: 'c-pri', grupoId: 'g-pri', tareas: [{ id: 'pri0', venceEn: enDias(9) }] }),
    curso({ id: 'c-pre', grupoId: 'g-pre', tareas: [{ id: 'pre0', venceEn: enDias(10) }] }),
  ];
  const hijos = [hijo('Mateo', 'g-sec'), hijo('Sofía', 'g-pri'), hijo('Ana', 'g-pre')];

  const porHijo = tareasPorHijo(cursos, hijos, { ahora: AHORA });
  assert.deepEqual(
    porHijo.map((g) => [g.hijo, g.visibles.length, g.ocultas]),
    [
      ['Mateo', 4, 2],
      ['Sofía', 1, 0],
      ['Ana', 1, 0],
    ],
  );
});

test('lo que no cabe se cuenta: un recorte callado es el mismo fallo con otra cara', () => {
  const tareas = Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, venceEn: enDias(i + 1) }));
  const [grupo] = tareasPorHijo([curso({ grupoId: 'g-1', tareas })], [hijo('Ana', 'g-1')], {
    ahora: AHORA,
  });
  assert.equal(grupo!.total, 9);
  assert.equal(grupo!.visibles.length, 4);
  assert.equal(grupo!.ocultas, 5);
});

test('el límite se puede subir cuando hay sitio en pantalla', () => {
  const tareas = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, venceEn: enDias(i + 1) }));
  const [grupo] = tareasPorHijo([curso({ grupoId: 'g-1', tareas })], [hijo('Ana', 'g-1')], {
    ahora: AHORA,
    limite: 8,
  });
  assert.equal(grupo!.visibles.length, 8);
  assert.equal(grupo!.ocultas, 0);
});

test('el hijo que no tiene nada que entregar aparece igual, con su lista vacía', () => {
  // «Sofía no tiene nada esta semana» es información, y es la mitad de las
  // veces. Esconderla deja al papá sin saber si es que no tiene o es que el
  // portal se la comió.
  const porHijo = tareasPorHijo(
    [curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1'), hijo('Sofía', 'g-2')],
    { ahora: AHORA },
  );
  assert.equal(porHijo.length, 2);
  assert.deepEqual(porHijo[1], {
    hijoId: 'alu-Sofía',
    hijo: 'Sofía',
    visibles: [],
    ocultas: 0,
    total: 0,
    pendientes: 0,
  });
});

test('los hijos salen en el orden en que se los dan, no en el de la tarea más urgente', () => {
  // Un papá que abre el portal dos días seguidos no debería encontrarse a sus
  // hijos cambiados de sitio porque el de en medio tenga un examen antes.
  const cursos = [
    curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(10) }] }),
    curso({ grupoId: 'g-2', tareas: [{ venceEn: enDias(1) }] }),
  ];
  const porHijo = tareasPorHijo(cursos, [hijo('Ana', 'g-1'), hijo('Beto', 'g-2')], {
    ahora: AHORA,
  });
  assert.deepEqual(
    porHijo.map((g) => g.hijo),
    ['Ana', 'Beto'],
  );
});

test('las pendientes solo cuentan lo que consta sin entregar, nunca los «no lo sé»', () => {
  const cursos = [
    curso({ id: 'abierto', grupoId: 'g-1', tareas: [{ id: 'ta', venceEn: enDias(1) }] }),
    curso({ id: 'cerrado', grupoId: 'g-1', tareas: [{ id: 'tb', venceEn: enDias(2) }] }),
  ];
  const [grupo] = tareasPorHijo(cursos, [hijo('Ana', 'g-1')], {
    ahora: AHORA,
    entregas: { cursosConsultados: new Set(['abierto']), entregadas: new Set() },
  });
  assert.equal(grupo!.visibles.length, 2);
  assert.equal(grupo!.pendientes, 1, 'la del curso que no se abrió no suma');
});

test('las tareas de un grupo que no es de ningún hijo van a su propio renglón, al final', () => {
  const porHijo = tareasPorHijo(
    [
      curso({ grupoId: 'g-1', tareas: [{ venceEn: enDias(2) }] }),
      curso({ grupoId: 'g-ajeno', grupoNombre: '5o A', tareas: [{ venceEn: enDias(1) }] }),
    ],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.deepEqual(
    porHijo.map((g) => [g.hijo, g.hijoId]),
    [
      ['Ana', 'alu-Ana'],
      ['5o A', null],
    ],
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   Qué cursos vale la pena abrir
   ══════════════════════════════════════════════════════════════════════════ */

test('solo se abren los cursos de lo que vence esta semana, no los de dentro de tres', () => {
  // La lista enseña tres semanas porque el papá quiere ver lo que viene; «¿la
  // entregó?» solo importa de lo que vence ya. Sin este recorte, el tope de
  // peticiones se gasta en un trabajo de dentro de quince días.
  const tareas = tareasProximas(
    [
      curso({ id: 'esta-semana', grupoId: 'g-1', tareas: [{ venceEn: enDias(2) }] }),
      curso({ id: 'en-tres', grupoId: 'g-1', tareas: [{ venceEn: enDias(18) }] }),
    ],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.deepEqual(cursosPorConsultar(tareas, { ahora: AHORA }), ['esta-semana']);
});

test('un curso con dos tareas esta semana se abre una sola vez', () => {
  const tareas = tareasProximas(
    [curso({ id: 'uno', grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }, { venceEn: enDias(3) }] })],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.deepEqual(cursosPorConsultar(tareas, { ahora: AHORA }), ['uno']);
});

test('con gemelos, el curso compartido tampoco se abre dos veces', () => {
  const tareas = tareasProximas(
    [curso({ id: 'uno', grupoId: 'g-1', tareas: [{ venceEn: enDias(1) }] })],
    [hijo('Ana', 'g-1'), hijo('Luis', 'g-1')],
    { ahora: AHORA },
  );
  assert.equal(tareas.length, 2, 'dos renglones, uno por gemelo');
  assert.deepEqual(cursosPorConsultar(tareas, { ahora: AHORA }), ['uno'], 'una sola petición');
});

test('sin nada que venza pronto no se abre ningún curso', () => {
  const tareas = tareasProximas(
    [curso({ id: 'lejos', grupoId: 'g-1', tareas: [{ venceEn: enDias(15) }] })],
    [hijo('Ana', 'g-1')],
    { ahora: AHORA },
  );
  assert.deepEqual(cursosPorConsultar(tareas, { ahora: AHORA }), []);
});
