import test from 'node:test';
import assert from 'node:assert/strict';

import type { CicloDeEstructura, GrupoDeEstructura } from '../../../lib/api';
import {
  cicloInicial,
  cicloSugerido,
  combinaciones,
  estadoDeCiclo,
  fechaCorta,
  inferirDeNombre,
  nivelesPermitidos,
  ocupacion,
  unidadDe,
  porQueNoSeArchiva,
  problemaDeCiclo,
  problemaDeGrupo,
  sinRepetidos,
} from './formulario';

const ciclo = (extra: Partial<CicloDeEstructura> = {}): CicloDeEstructura => ({
  id: 'c1',
  calendario: 'ESCOLAR_SEP',
  nombre: '2025-2026',
  inicia: '2025-08-25T00:00:00.000Z',
  termina: '2026-07-15T00:00:00.000Z',
  vigente: true,
  cerradoEn: null,
  grupos: 0,
  ...extra,
});

const grupo = (extra: Partial<GrupoDeEstructura> = {}): GrupoDeEstructura => ({
  id: 'g1',
  cicloId: 'c1',
  nombre: '1o Primaria A',
  nivel: 'PRIMARIA',
  grado: 1,
  letra: 'A',
  cupo: null,
  programaId: null,
  programa: null,
  archivadoEn: null,
  alumnos: 0,
  cursos: 0,
  ...extra,
});

test('el estado del ciclo sale de vigente y cerradoEn, y cerrado gana', () => {
  assert.equal(estadoDeCiclo(ciclo()), 'vigente');
  assert.equal(estadoDeCiclo(ciclo({ vigente: false })), 'por-activar');
  assert.equal(estadoDeCiclo(ciclo({ vigente: false, cerradoEn: '2026-07-20T00:00:00.000Z' })), 'cerrado');
  assert.equal(estadoDeCiclo(ciclo({ vigente: true, cerradoEn: '2026-07-20T00:00:00.000Z' })), 'cerrado');
});

test('las fechas se escriben sin pasar por la zona horaria', () => {
  assert.equal(fechaCorta('2026-08-24'), '24 ago 2026');
  assert.equal(fechaCorta('2027-01-01T00:00:00.000Z'), '1 ene 2027');
});

test('el ciclo sugerido sigue al último, o toma el año escolar que corre si no hay ninguno', () => {
  assert.deepEqual(cicloSugerido([ciclo()], '2026-12-05'), {
    nombre: '2026-2027',
    inicia: '2026-08-24',
    termina: '2027-07-16',
  });
  // sin ciclos: de junio en adelante ya es el que empieza; antes, el que está corriendo
  assert.equal(cicloSugerido([], '2026-12-05').nombre, '2026-2027');
  assert.equal(cicloSugerido([], '2026-03-10').nombre, '2025-2026');
  // varios: el que termina más tarde, no el último de la lista
  assert.equal(
    cicloSugerido([ciclo({ termina: '2028-07-14' }), ciclo({ termina: '2026-07-15' })], '2026-12-05').nombre,
    '2028-2029',
  );
});

test('un ciclo se revisa en pantalla con las reglas de la API: fechas, nombre repetido y traslape', () => {
  const otros = [ciclo()];
  assert.equal(problemaDeCiclo({ nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, otros, null), null);
  assert.match(problemaDeCiclo({ nombre: '2026-2027', inicia: '2027-07-16', termina: '2026-08-24' }, otros, null)!, /terminar después/);
  assert.match(problemaDeCiclo({ nombre: ' 2025-2026 ', inicia: '2030-08-24', termina: '2031-07-16' }, otros, null)!, /Ya existe/);
  assert.match(problemaDeCiclo({ nombre: 'Intensivo', inicia: '2026-06-01', termina: '2026-09-30' }, otros, null)!, /se encíman con el ciclo «2025-2026»/);
  // editarse a sí mismo no es un choque
  assert.equal(problemaDeCiclo({ nombre: '2025-2026', inicia: '2025-08-25', termina: '2026-07-15' }, otros, 'c1'), null);
});

test('«1º y 2º, A y B» son cuatro grupos con su nombre ya armado', () => {
  const r = combinaciones({ nivel: 'PRIMARIA', grados: [2, 1], letras: ['b', 'A'] });
  assert.deepEqual(
    r.map((g) => g.nombre),
    ['1o Primaria A', '1o Primaria B', '2o Primaria A', '2o Primaria B'],
  );
  assert.deepEqual(r[0], { nivel: 'PRIMARIA', grado: 1, letra: 'A', nombre: '1o Primaria A' });
});

test('los grados que no existen en el nivel y lo repetido se descartan', () => {
  const r = combinaciones({ nivel: 'SECUNDARIA', grados: [1, 1, 4, 9, 3], letras: ['A', 'A', ' '] });
  assert.deepEqual(
    r.map((g) => g.nombre),
    ['1o Secundaria A', '3o Secundaria A'],
  );
});

test('sin letra no hay grupos en K-12, pero en universidad sale uno por cuatrimestre y lleva la carrera', () => {
  assert.deepEqual(combinaciones({ nivel: 'PRIMARIA', grados: [1], letras: [] }), []);
  const u = combinaciones({ nivel: 'UNIVERSIDAD', grados: [1, 2], letras: [], programa: 'Derecho' });
  assert.deepEqual(
    u.map((g) => [g.nombre, g.letra]),
    [
      ['Derecho 1er cuatrimestre', null],
      ['Derecho 2o cuatrimestre', null],
    ],
  );
});

test('lo que ya existe en el ciclo no se ofrece otra vez, ni lo archivado (se restaura)', () => {
  const porCrear = combinaciones({ nivel: 'PRIMARIA', grados: [1], letras: ['A', 'B', 'C'] });
  const r = sinRepetidos(porCrear, [
    grupo({ nombre: '1o Primaria A' }),
    grupo({ id: 'g2', nombre: '1o primaria b', archivadoEn: '2026-12-01T00:00:00.000Z' }),
  ]);
  assert.deepEqual(r.nuevos.map((g) => g.nombre), ['1o Primaria C']);
  assert.deepEqual(r.repetidos.map((g) => g.nombre), ['1o Primaria A', '1o Primaria B']);
  assert.equal(r.archivados, 1);
});

test('la ocupación dice cuántos hay y si ya no cabe nadie', () => {
  assert.deepEqual(ocupacion({ alumnos: 12, cupo: null }), { texto: '12', lleno: false });
  assert.deepEqual(ocupacion({ alumnos: 12, cupo: 30 }), { texto: '12 de 30', lleno: false });
  assert.deepEqual(ocupacion({ alumnos: 30, cupo: 30 }), { texto: '30 de 30', lleno: true });
});

test('un grupo con alumnos o con cursos no se archiva, y el motivo dice cuántos', () => {
  assert.equal(porQueNoSeArchiva({ alumnos: 0, cursos: 0 }), null);
  assert.match(porQueNoSeArchiva({ alumnos: 1, cursos: 5 })!, /1 alumno activo/);
  assert.match(porQueNoSeArchiva({ alumnos: 0, cursos: 2 })!, /2 cursos/);
});

test('un grupo suelto se revisa con la regla de grado, letra y cupo, y el cupo no baja de los alumnos', () => {
  const base = { nivel: 'PRIMARIA' as const, grado: 1, letra: 'A', cupo: '', programa: null };
  assert.equal(problemaDeGrupo(base, 0), null);
  assert.match(problemaDeGrupo({ ...base, grado: 7 }, 0)!, /del 1 al 6/);
  assert.match(problemaDeGrupo({ ...base, letra: '' }, 0)!, /letra/);
  assert.match(problemaDeGrupo({ ...base, cupo: '0' }, 0)!, /cupo/i);
  assert.match(problemaDeGrupo({ ...base, cupo: '20' }, 25)!, /25 alumnos activos/);
  assert.equal(problemaDeGrupo({ ...base, cupo: '25' }, 25), null);
});

test('al entrar se abre el ciclo vigente; sin vigente, el abierto más reciente; y si todos cerraron, el último', () => {
  const vigente = ciclo({ id: 'v' });
  const proximo = ciclo({ id: 'p', vigente: false, inicia: '2026-08-24T00:00:00.000Z' });
  const viejo = ciclo({ id: 'x', vigente: false, cerradoEn: '2025-07-20T00:00:00.000Z', inicia: '2024-08-26T00:00:00.000Z' });
  assert.equal(cicloInicial([viejo, proximo, vigente]), 'v');
  assert.equal(cicloInicial([viejo, proximo]), 'p');
  assert.equal(cicloInicial([viejo]), 'x');
  assert.equal(cicloInicial([]), null);
});

test('quien no tiene recorte elige cualquier nivel; una dirección, solo los suyos', () => {
  assert.equal(nivelesPermitidos(null).length, 5);
  assert.deepEqual(nivelesPermitidos({ niveles: ['SECUNDARIA', 'PRIMARIA'], programaIds: [] }), ['PRIMARIA', 'SECUNDARIA']);
  // una coordinadora de carrera solo crea grupos de universidad
  assert.deepEqual(nivelesPermitidos({ niveles: [], programaIds: ['p1'] }), ['UNIVERSIDAD']);
});

test('la unidad de cada nivel se dice como la dice su gente', () => {
  assert.equal(unidadDe('PRIMARIA'), 'Grado');
  assert.equal(unidadDe('PREPARATORIA'), 'Semestre');
  assert.equal(unidadDe('UNIVERSIDAD'), 'Cuatrimestre');
});

test('el grado y la letra de un grupo viejo se leen de su nombre', () => {
  assert.deepEqual(inferirDeNombre('1o Primaria A', 'PRIMARIA'), { grado: 1, letra: 'A' });
  assert.deepEqual(inferirDeNombre('Kínder 2 B', 'PREESCOLAR'), { grado: 2, letra: 'B' });
  assert.deepEqual(inferirDeNombre('3er Semestre', 'PREPARATORIA'), { grado: 3, letra: null });
  assert.deepEqual(inferirDeNombre('Derecho 2o cuatrimestre', 'UNIVERSIDAD'), { grado: 2, letra: null });
  assert.deepEqual(inferirDeNombre('  2° secundaria   c ', 'SECUNDARIA'), { grado: 2, letra: 'C' });
});

test('lo que no se reconoce o no cabe en el nivel queda sin grado, para pedirlo', () => {
  assert.deepEqual(inferirDeNombre('Grupo especial', 'PRIMARIA'), { grado: null, letra: null });
  assert.deepEqual(inferirDeNombre('9o Primaria A', 'PRIMARIA'), { grado: null, letra: 'A' });
});
