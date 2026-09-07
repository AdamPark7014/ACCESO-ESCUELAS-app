/**
 * El orden de los hijos en el portal, comprobado.
 *
 * Lo que se está fijando aquí es sobre todo una propiedad: **el orden no
 * depende del orden en que lleguen**. Esa es la razón de existir de la función,
 * porque el servidor los manda por `creadoEn: 'desc'` —la fecha de alta— y esa
 * fecha cambia el día que administración rehace un expediente.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { HijoPortalFamilia, NivelEscolar } from '@escuela/dominio';

import { ordenarHijos } from './orden-hijos';

function hijo(
  nombre: string,
  nivel: NivelEscolar,
  grupo: string | null = 'A',
  id = `alu-${nombre}`,
): HijoPortalFamilia {
  return {
    id,
    nivel,
    persona: { id: `per-${nombre}`, nombre },
    grupo: grupo === null ? null : { id: `g-${grupo}`, nombre: grupo },
    tutores: [],
  } as unknown as HijoPortalFamilia;
}

const nombres = (hijos: HijoPortalFamilia[]) => hijos.map((h) => h.persona.nombre);

test('sin hijos no hay nada que ordenar y no revienta', () => {
  assert.deepEqual(ordenarHijos([]), []);
});

test('los hijos salen del mayor al menor, no por fecha de alta', () => {
  // El caso de la familia de tres. Llegan en el orden en que se capturaron.
  const llegan = [
    hijo('Ana', 'PREESCOLAR'),
    hijo('Mateo', 'SECUNDARIA'),
    hijo('Sofía', 'PRIMARIA'),
  ];
  assert.deepEqual(nombres(ordenarHijos(llegan)), ['Mateo', 'Sofía', 'Ana']);
});

test('preparatoria va antes que secundaria', () => {
  const orden = ordenarHijos([hijo('Chico', 'SECUNDARIA'), hijo('Grande', 'PREPARATORIA')]);
  assert.deepEqual(nombres(orden), ['Grande', 'Chico']);
});

test('el orden es el mismo llegue como llegue la lista', () => {
  // La propiedad que importa: administración rehace el alta de uno y el
  // servidor lo manda primero. El papá tiene que seguir encontrando a sus
  // hijos donde estaban.
  const a = [hijo('Ana', 'PREESCOLAR'), hijo('Mateo', 'SECUNDARIA'), hijo('Sofía', 'PRIMARIA')];
  const b = [hijo('Sofía', 'PRIMARIA'), hijo('Ana', 'PREESCOLAR'), hijo('Mateo', 'SECUNDARIA')];
  assert.deepEqual(nombres(ordenarHijos(a)), nombres(ordenarHijos(b)));
});

test('dentro del mismo nivel manda el grupo y luego el nombre', () => {
  const orden = ordenarHijos([
    hijo('Zoe', 'PRIMARIA', '3B'),
    hijo('Beto', 'PRIMARIA', '3B'),
    hijo('Ana', 'PRIMARIA', '1A'),
  ]);
  assert.deepEqual(nombres(orden), ['Ana', 'Beto', 'Zoe']);
});

test('los grupos se comparan con números y no como texto: 2A va antes que 10A', () => {
  // Sin `numeric` en el cotejador, «10A» se ordena antes que «2A» porque el
  // «1» es menor que el «2». En un colegio con más de nueve grupos eso deja
  // la lista revuelta sin motivo visible.
  const orden = ordenarHijos([
    hijo('Diez', 'PRIMARIA', '10A'),
    hijo('Dos', 'PRIMARIA', '2A'),
  ]);
  assert.deepEqual(nombres(orden), ['Dos', 'Diez']);
});

test('los acentos y la eñe no mandan a nadie al final de la lista', () => {
  const orden = ordenarHijos([
    hijo('Zoe', 'PRIMARIA', 'A'),
    hijo('Ñoño', 'PRIMARIA', 'A'),
    hijo('Ángel', 'PRIMARIA', 'A'),
  ]);
  assert.deepEqual(nombres(orden), ['Ángel', 'Ñoño', 'Zoe']);
});

test('el hijo sin grupo asignado va después de los que sí lo tienen', () => {
  // Es el caso raro —recién inscrito, o cambiando de salón— y no debe abrir
  // la pantalla del papá.
  const orden = ordenarHijos([
    hijo('SinGrupo', 'PRIMARIA', null),
    hijo('ConGrupo', 'PRIMARIA', '3B'),
  ]);
  assert.deepEqual(nombres(orden), ['ConGrupo', 'SinGrupo']);
});

test('dos hermanos idénticos en todo se desempatan por id, que no cambia', () => {
  // Pasa con los nombres compuestos que la escuela captura a medias. Sin este
  // desempate quedarían en el orden en que llegaron, que es el que se quita.
  const orden = ordenarHijos([
    hijo('José', 'PRIMARIA', '3B', 'alu-zzz'),
    hijo('José', 'PRIMARIA', '3B', 'alu-aaa'),
  ]);
  assert.deepEqual(
    orden.map((h) => h.id),
    ['alu-aaa', 'alu-zzz'],
  );
});

test('no se toca la lista que se recibe', () => {
  // La lista original es la que React tiene en estado. Ordenarla en el sitio
  // dispara repintados que no cuadran con el estado anterior.
  const original = [hijo('Ana', 'PREESCOLAR'), hijo('Mateo', 'SECUNDARIA')];
  const antes = nombres(original);
  ordenarHijos(original);
  assert.deepEqual(nombres(original), antes);
});

test('un nivel que el portal no conozca no rompe el orden: se va al final', () => {
  const raro = hijo('Raro', 'INICIAL' as NivelEscolar);
  const orden = ordenarHijos([raro, hijo('Ana', 'PREESCOLAR')]);
  assert.deepEqual(nombres(orden), ['Ana', 'Raro']);
});
