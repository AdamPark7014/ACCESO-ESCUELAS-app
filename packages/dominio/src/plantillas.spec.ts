import test from 'node:test';
import assert from 'node:assert/strict';

import { CAMPOS_FORMATIVOS, PLANTILLAS, armarEstructura, materiasSep } from './plantillas';
import { TIPOS_INSTITUCION } from './enums';

const ok = (r: ReturnType<typeof armarEstructura>) => {
  if (!r.ok) throw new Error(r.mensaje);
  return r.valor;
};
const error = (r: ReturnType<typeof armarEstructura>) => (r.ok ? '' : r.mensaje);

test('Primaria Simulada: preescolar 3 grados y primaria 6, A y B → 18 grupos', () => {
  const e = ok(
    armarEstructura('PREESCOLAR_PRIMARIA', [
      { nivel: 'PREESCOLAR', grados: 3, gruposPorGrado: 2, cupo: 25 },
      { nivel: 'PRIMARIA', grados: 6, gruposPorGrado: 2, cupo: 35 },
    ]),
  );
  assert.equal(e.conteos.grupos, 18);
  assert.equal(e.conteos.niveles, 2);
  assert.deepEqual(
    e.grupos.slice(0, 3).map((g) => g.nombre),
    ['Kínder 1 A', 'Kínder 1 B', 'Kínder 2 A'],
  );
  assert.equal(e.grupos.at(-1)!.nombre, '6o Primaria B');
  assert.equal(e.grupos.find((g) => g.nivel === 'PRIMARIA')!.cupo, 35);
  // Los cuatro campos formativos en cada nivel, con el nivel en el nombre porque se repiten.
  assert.equal(e.conteos.materias, 8);
  assert.ok(
    e.materias.some((m) => m.nombre === 'Lenguajes (Preescolar)' && m.nivel === 'PREESCOLAR'),
  );
  const lp = e.materias.find((m) => m.nombre === 'Lenguajes (Primaria)')!;
  assert.deepEqual(lp.grados, [1, 2, 3, 4, 5, 6]);
  const prim = e.niveles.find((n) => n.nivel === 'PRIMARIA')!;
  assert.equal(prim.organizacion, 'GRUPO_FIJO');
  assert.equal(prim.periodicidad, 'ANUAL');
  assert.equal(prim.turno, 'Matutino');
  assert.deepEqual(prim.materiasPorGrado[4], [...CAMPOS_FORMATIVOS]);
});

test('una primaria sola no le agrega el nivel al nombre de la materia', () => {
  const e = ok(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA' }]));
  assert.deepEqual(
    e.materias.map((m) => m.nombre),
    [...CAMPOS_FORMATIVOS],
  );
  assert.equal(e.conteos.grupos, 6);
});

test('secundaria lleva sus disciplinas y cambia Biología, Física y Química por grado', () => {
  assert.ok(materiasSep('SECUNDARIA', 1).includes('Biología'));
  assert.ok(materiasSep('SECUNDARIA', 2).includes('Física'));
  assert.ok(materiasSep('SECUNDARIA', 3).includes('Química'));
  assert.ok(!materiasSep('SECUNDARIA', 2).includes('Biología'));
  const e = ok(armarEstructura('SECUNDARIA', [{ nivel: 'SECUNDARIA', gruposPorGrado: 3 }]));
  assert.equal(e.conteos.grupos, 9);
  assert.deepEqual(e.materias.find((m) => m.nombre === 'Química')!.grados, [3]);
  assert.deepEqual(e.materias.find((m) => m.nombre === 'Matemáticas')!.grados, [1, 2, 3]);
});

test('prepa semestral: 6 semestres con base del MCCEMS y periodicidad semestral', () => {
  const e = ok(armarEstructura('PREPA_SEMESTRAL'));
  const n = e.niveles[0]!;
  assert.equal(n.periodicidad, 'SEMESTRAL');
  assert.equal(n.grados, 6);
  assert.equal(e.conteos.grupos, 6);
  for (let s = 1; s <= 6; s++)
    assert.ok(n.materiasPorGrado[s]!.length > 0, `semestre ${s} sin materias`);
  assert.equal(e.grupos[0]!.nombre, '1er Semestre A');
});

test('universidad: solo el nivel, en oferta libre semestral, sin grupos ni materias', () => {
  const e = ok(armarEstructura('UNIVERSIDAD', [{ nivel: 'UNIVERSIDAD', gruposPorGrado: 5 }]));
  assert.equal(e.conteos.grupos, 0);
  assert.equal(e.conteos.materias, 0);
  assert.equal(e.niveles[0]!.organizacion, 'OFERTA_LIBRE');
  assert.equal(e.niveles[0]!.periodicidad, 'SEMESTRAL');
});

test('mixta admite cualquier nivel; sin niveles toma los de la plantilla', () => {
  const e = ok(armarEstructura('MIXTA', [{ nivel: 'PREPARATORIA' }, { nivel: 'UNIVERSIDAD' }]));
  assert.deepEqual(
    e.niveles.map((n) => n.organizacion),
    ['GRUPO_FIJO', 'OFERTA_LIBRE'],
  );
  for (const t of TIPOS_INSTITUCION) {
    const v = ok(armarEstructura(t, []));
    assert.deepEqual(
      v.niveles.map((n) => n.nivel),
      PLANTILLAS[t].nivelesPorDefecto,
    );
  }
});

test('valida límites con mensajes en español', () => {
  assert.equal(error(armarEstructura('OTRA')), 'Elige el tipo de institución.');
  assert.match(error(armarEstructura('SECUNDARIA', [{ nivel: 'PRIMARIA' }])), /no lleva primaria/);
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA', grados: 7 }])),
    /de 1 a 6/,
  );
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA', gruposPorGrado: 27 }])),
    /de la A a la Z/,
  );
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA', cupo: 500 }])),
    /cupo/,
  );
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA', cupo: 0 }])),
    /cupo/,
  );
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA' }, { nivel: 'PRIMARIA' }])),
    /dos veces/,
  );
  assert.match(error(armarEstructura('MIXTA', [{ nivel: 'KINDER' }])), /no existe/);
  assert.match(
    error(armarEstructura('PREESCOLAR_PRIMARIA', [{ nivel: 'PRIMARIA', gruposPorGrado: 1.5 }])),
    /grupos por grado/,
  );
});

test('26 letras es el tope: la última es la Z', () => {
  const e = ok(
    armarEstructura('SECUNDARIA', [{ nivel: 'SECUNDARIA', grados: 1, gruposPorGrado: 26 }]),
  );
  assert.equal(e.grupos.at(-1)!.letra, 'Z');
});

test('listas verificadas contra la SEP: Geografía solo en 1.° de secundaria y bachillerato del MCCEMS por semestre', () => {
  assert.ok(materiasSep('SECUNDARIA', 1).includes('Geografía'));
  assert.ok(!materiasSep('SECUNDARIA', 2).includes('Geografía'));
  assert.ok(!materiasSep('SECUNDARIA', 3).includes('Geografía'));
  assert.equal(materiasSep('SECUNDARIA', 1).length, 11);
  assert.deepEqual(materiasSep('PRIMARIA', 3), [
    'Lenguajes',
    'Saberes y Pensamiento Científico',
    'Ética, Naturaleza y Sociedades',
    'De lo Humano y lo Comunitario',
  ]);
  assert.ok(materiasSep('PREPARATORIA', 1).includes('Lengua y Comunicación I'));
  assert.ok(materiasSep('PREPARATORIA', 4).includes('Conciencia Histórica I'));
  assert.ok(materiasSep('PREPARATORIA', 5).includes('Inglés V'));
  assert.ok(!materiasSep('PREPARATORIA', 6).some((m) => m.startsWith('Inglés')));
  assert.deepEqual(materiasSep('UNIVERSIDAD', 1), []);
});

test('porGrado: letras y cupo distintos por grado (asistente de estructura)', () => {
  const e = ok(
    armarEstructura('MIXTA', [
      {
        nivel: 'PRIMARIA',
        grados: 3,
        gruposPorGrado: 2,
        cupo: 30,
        porGrado: [
          { grado: 1, gruposPorGrado: 3, cupo: 25 },
          { grado: 3, gruposPorGrado: 1 },
        ],
      },
    ]),
  );
  assert.deepEqual(
    e.grupos.map((g) => `${g.nombre}:${g.cupo}`),
    [
      '1o Primaria A:25',
      '1o Primaria B:25',
      '1o Primaria C:25',
      '2o Primaria A:30',
      '2o Primaria B:30',
      '3o Primaria A:30',
    ],
  );
});

test('porGrado: rechaza grados fuera del nivel, repetidos y letras imposibles', () => {
  const base = { nivel: 'PRIMARIA', grados: 6 };
  assert.match(error(armarEstructura('MIXTA', [{ ...base, porGrado: [{ grado: 7, gruposPorGrado: 2 }] }])), /grado/i);
  assert.match(
    error(armarEstructura('MIXTA', [{ ...base, porGrado: [{ grado: 2 }, { grado: 2, gruposPorGrado: 3 }] }])),
    /grado/i,
  );
  assert.match(error(armarEstructura('MIXTA', [{ ...base, porGrado: [{ grado: 1, gruposPorGrado: 27 }] }])), /26|grupos/i);
  assert.match(error(armarEstructura('MIXTA', [{ ...base, porGrado: [{ grado: 1, cupo: 0 }] }])), /cupo/i);
});
