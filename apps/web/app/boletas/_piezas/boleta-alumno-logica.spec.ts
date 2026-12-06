import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { ESCALA_DE_BOLETA } from '@escuela/dominio';

import { CALIFICACION_APROBATORIA, CALIFICACION_MAXIMA, CALIFICACION_MINIMA } from '../../../lib/api';
import {
  aspectoDeMateria,
  boletaQueSeAbre,
  boletasDelMasNuevoAlMasViejo,
  frasePorMateria,
  materiasParaPintar,
  presentacionDeLaBoleta,
  presentacionDelAlumno,
  primerNombre,
  resultadoDeLaBoleta,
  type BoletaDelAlumno,
} from './boleta-alumno-logica';

function boleta(
  id: string,
  nivel: string,
  grupo: { nombre: string; grado?: number | null } | null,
  extra: Partial<{ publicadaEn: string | null; periodo: string; snapshot: unknown }> = {},
): BoletaDelAlumno {
  return {
    id,
    tenantId: 't1',
    alumnoId: 'al-1',
    cicloId: 'ci-1',
    periodo: extra.periodo ?? 'Parcial 1',
    publicada: true,
    publicadaEn: extra.publicadaEn === undefined ? '2026-12-01T00:00:00.000Z' : extra.publicadaEn,
    snapshot:
      (extra.snapshot as never) ??
      ([
        { cursoId: 'c2', cursoNombre: 'Español', valor: 78, comentario: '  Lee con gusto  ' },
        { cursoId: 'c1', cursoNombre: 'Matemáticas', valor: 92, comentario: '' },
        { cursoId: 'c3', cursoNombre: 'Artes', valor: 55.5, comentario: '' },
      ] as never),
    alumno: { id: 'al-1', nivel, persona: { nombre: 'Iker Ruiz Pérez' }, grupo: grupo ? { id: 'g1', ...grupo } : null },
    ciclo: { id: 'ci-1', nombre: '2026-2027' },
  } as unknown as BoletaDelAlumno;
}

describe('la escala de la boleta es una sola: la del dominio, la de la web y la de la API', () => {
  it('lib/api.ts dice lo mismo que el dominio', () => {
    assert.deepEqual(
      { minima: CALIFICACION_MINIMA, maxima: CALIFICACION_MAXIMA, aprobatoria: CALIFICACION_APROBATORIA },
      { ...ESCALA_DE_BOLETA },
    );
  });
});

describe('presentacionDeLaBoleta — nivel y grado salen de la propia boleta', () => {
  it('preescolar y primaria de 1.º a 3.º: visual; de 4.º a 6.º: con color; de secundaria en adelante: completa', () => {
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PREESCOLAR', { nombre: 'Kínder 2 A', grado: 2 })), 'VISUAL');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '1o Primaria A', grado: 1 })), 'VISUAL');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '3o Primaria B', grado: 3 })), 'VISUAL');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '4o Primaria A', grado: 4 })), 'CON_COLOR');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '6o Primaria A', grado: 6 })), 'CON_COLOR');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'SECUNDARIA', { nombre: '1o Secundaria A', grado: 1 })), 'COMPLETA');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PREPARATORIA', { nombre: '1er Semestre A' })), 'COMPLETA');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'UNIVERSIDAD', { nombre: 'Derecho 3er cuatrimestre', grado: 3 })), 'COMPLETA');
  });

  it('un grupo anterior a la estructura (sin grado) se lee del nombre; sin nombre legible, primaria recibe la del medio', () => {
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '2o Primaria A', grado: null })), 'VISUAL');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: '5o Primaria A', grado: null })), 'CON_COLOR');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', { nombre: 'Grupo especial' })), 'CON_COLOR');
    assert.equal(presentacionDeLaBoleta(boleta('b', 'PRIMARIA', null)), 'CON_COLOR');
  });

  it('presentacionDelAlumno toma la de la boleta más reciente, y es null mientras no hay nada', () => {
    assert.equal(presentacionDelAlumno(null), null);
    assert.equal(presentacionDelAlumno([]), null);
    assert.equal(presentacionDelAlumno([boleta('b', 'PRIMARIA', { nombre: '1o Primaria A', grado: 1 })]), 'VISUAL');
  });
});

describe('qué boleta se abre', () => {
  const vieja = boleta('vieja', 'PRIMARIA', null, { publicadaEn: '2026-10-01T00:00:00.000Z', periodo: 'Parcial 1' });
  const nueva = boleta('nueva', 'PRIMARIA', null, { publicadaEn: '2026-12-01T00:00:00.000Z', periodo: 'Parcial 2' });
  const sinFecha = boleta('sin-fecha', 'PRIMARIA', null, { publicadaEn: null, periodo: 'Parcial 3' });

  it('la más nueva primero; las que no traen fecha, al final', () => {
    assert.deepEqual(boletasDelMasNuevoAlMasViejo([vieja, sinFecha, nueva]).map((b) => b.id), ['nueva', 'vieja', 'sin-fecha']);
  });

  it('sin petición, la más nueva; con `?boleta=` (el aviso), esa; si la pedida no es suya, la más nueva', () => {
    assert.equal(boletaQueSeAbre([vieja, nueva])?.id, 'nueva');
    assert.equal(boletaQueSeAbre([vieja, nueva], 'vieja')?.id, 'vieja');
    assert.equal(boletaQueSeAbre([vieja, nueva], 'de-otro-alumno')?.id, 'nueva');
    assert.equal(boletaQueSeAbre([], 'vieja'), null);
  });
});

describe('materiasParaPintar y resultadoDeLaBoleta', () => {
  it('en orden alfabético (no se pone arriba la más baja), con cifra, resultado y comentario limpio', () => {
    const m = materiasParaPintar(boleta('b', 'PRIMARIA', null));
    assert.deepEqual(m.map((x) => x.nombre), ['Artes', 'Español', 'Matemáticas']);
    assert.deepEqual(m.map((x) => x.cifra), ['55.5', '78', '92']);
    assert.deepEqual(m.map((x) => x.resultado), ['A_REFORZAR', 'BIEN', 'EXCELENTE']);
    assert.deepEqual(m.map((x) => x.comentario), [null, 'Lee con gusto', null]);
  });

  it('una boleta anterior a `armarSnapshot` (arreglo vacío) o un JSON mal formado no tumba la pantalla', () => {
    assert.deepEqual(materiasParaPintar(boleta('b', 'PRIMARIA', null, { snapshot: [] })), []);
    assert.deepEqual(materiasParaPintar(boleta('b', 'PRIMARIA', null, { snapshot: { raro: true } })), []);
    assert.equal(resultadoDeLaBoleta(boleta('b', 'PRIMARIA', null, { snapshot: [] })), null);
  });

  it('el resultado de la boleta es el de su promedio, con la misma cuenta de la boleta completa', () => {
    const r = resultadoDeLaBoleta(boleta('b', 'PRIMARIA', null));
    assert.deepEqual(r, { promedio: 75.2, cifra: '75.2', resultado: 'BIEN' });
  });

  it('una cifra que no es número se descarta; una fuera de la escala no recibe carita', () => {
    const b = boleta('b', 'PRIMARIA', null, {
      snapshot: [
        { cursoId: 'c1', cursoNombre: 'Matemáticas', valor: Number.NaN, comentario: '' },
        { cursoId: 'c2', cursoNombre: 'Español', valor: 120, comentario: '' },
      ],
    });
    const m = materiasParaPintar(b);
    assert.equal(m.length, 1);
    assert.equal(m[0]!.resultado, null);
    assert.equal(frasePorMateria(m[0]!), 'Español: 120');
  });

  it('el lector de pantalla oye la materia, el resultado y la cifra', () => {
    assert.equal(frasePorMateria({ nombre: 'Matemáticas', cifra: '92', resultado: 'EXCELENTE' }), 'Matemáticas: Excelente, 92');
    assert.equal(frasePorMateria({ nombre: 'Artes', cifra: '55.5', resultado: 'A_REFORZAR' }), 'Artes: A reforzar, 55.5');
  });

  it('el primer nombre para saludar', () => {
    assert.equal(primerNombre('Iker Ruiz Pérez'), 'Iker');
    assert.equal(primerNombre('  María  José '), 'María');
    assert.equal(primerNombre(''), '');
  });
});

describe('aspectoDeMateria — ícono y color por el nombre de la materia', () => {
  const casos: Array<[string, string]> = [
    ['Matemáticas', 'calculo'],
    ['Pensamiento matemático', 'calculo'],
    ['Español', 'lectura'],
    ['Lenguaje y comunicación', 'lectura'],
    ['Inglés', 'idioma'],
    ['Lengua extranjera', 'idioma'],
    ['Ciencias naturales', 'ciencia'],
    ['Exploración del mundo natural', 'ciencia'],
    ['Física', 'ciencia'],
    ['Educación Física', 'deporte'],
    ['Historia', 'sociedad'],
    ['Formación Cívica y Ética', 'sociedad'],
    ['Música', 'musica'],
    ['Artes', 'arte'],
    ['Expresión artística', 'arte'],
    ['Computación', 'computo'],
    ['Desarrollo personal y social', 'personal'],
    ['Taller de cocina', 'escuela'],
  ];
  for (const [nombre, icono] of casos) {
    it(`${nombre} → ${icono}`, () => {
      assert.equal(aspectoDeMateria(nombre).icono, icono);
    });
  }

  it('la misma materia siempre recibe el mismo color, también la que ninguna regla reconoce', () => {
    assert.deepEqual(aspectoDeMateria('Taller de cocina'), aspectoDeMateria('taller de cocina'));
    assert.deepEqual(aspectoDeMateria('Taller de cocina'), aspectoDeMateria('Taller de cocina'));
  });

  it('un departamento no es un arte', () => {
    assert.equal(aspectoDeMateria('Departamento de partes').icono, 'escuela');
  });
});
