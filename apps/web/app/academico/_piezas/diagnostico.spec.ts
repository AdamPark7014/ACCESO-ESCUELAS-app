/**
 * El diagnóstico del espinazo académico, comprobado.
 *
 * Lo que estas pruebas defienden no es el texto: es la distinción entre **«no
 * hay»** y **«no se pudo mirar»**. Es la que se perdió cuando el aula se apagó
 * para los siete maestros del plantel y nadie lo vio, porque el recorte por
 * docente se había probado con simulacros y un simulacro devuelve las filas
 * que le pides.
 *
 * Un `null` pintado como cero le dice a un director que su colegio está vacío
 * cuando lo que se cayó fue la red, y lo empuja a correr un migrador que no
 * necesitaba. Los migradores escriben.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  CatalogoDeMaterias,
  CursoConSusDocentes,
  PeriodosDelCiclo,
  VistaPreviaDeDocentes,
} from '../../../lib/api';
import {
  medirEspinazo,
  portadaDelEspinazo,
  resumirCenso,
  type Cimiento,
  type DatosDelEspinazo,
  type IdCimiento,
} from './diagnostico';

/* ── Fábricas ───────────────────────────────────────────────────────────── */

const catalogo = (materias: number, cursosSinMateria: number): CatalogoDeMaterias => ({
  materias: Array.from({ length: materias }, (_, i) => ({
    id: `m${i}`,
    tenantId: 't',
    nombre: `Materia ${i}`,
    clave: null,
    nivel: null,
    activa: true,
  })),
  cursosSinMateria,
});

const periodos = (pesos: number[], cerrados = 0): PeriodosDelCiclo => {
  const suma = Math.round(pesos.reduce((t, p) => t + p, 0) * 1e6) / 1e6;
  const tolerancia = Math.max(pesos.length, 1) * 0.0005 + 1e-9;
  return {
    cicloId: 'c1',
    periodos: pesos.map((peso, i) => ({
      id: `p${i}`,
      nombre: `2026-T${i + 1}`,
      orden: i + 1,
      inicia: '2026-08-17T00:00:00.000Z',
      termina: '2026-11-30T00:00:00.000Z',
      peso,
      cerradoEn: i < cerrados ? '2026-12-01T00:00:00.000Z' : null,
      claveCanonica: true,
      boletas: 0,
    })),
    ponderacion: {
      periodos: pesos.length,
      suma,
      cuadra: pesos.length > 0 && Math.abs(1 - suma) <= tolerancia,
      faltante: Math.round((1 - suma) * 1e6) / 1e6,
      tolerancia,
      invalidos: [],
    },
  };
};

const previa = (p: Partial<VistaPreviaDeDocentes>): VistaPreviaDeDocentes => ({
  cursosTotales: 39,
  cursosConDocente: 39,
  cursosSinDocente: 0,
  yaMigrados: 0,
  seCrearian: 0,
  docenteInexistente: [],
  criterio: 'da igual aquí',
  ...p,
});

const cursoCon = (
  cursoId: string,
  filas: Array<{ vigente: boolean }>,
  error?: string,
): CursoConSusDocentes => ({
  cursoId,
  error,
  docentes: filas.map((f, i) => ({
    id: `${cursoId}-${i}`,
    usuario: { id: `u${i}`, nombre: `Maestro ${i}`, email: `m${i}@colegio.mx` },
    papel: 'TITULAR' as const,
    desde: '2026-08-17T00:00:00.000Z',
    hasta: f.vigente ? null : '2026-01-01T00:00:00.000Z',
    vigente: f.vigente,
  })),
});

const TODO_BIEN: DatosDelEspinazo = {
  catalogo: catalogo(20, 0),
  cursosDelPlantel: 39,
  hayCiclo: true,
  periodos: periodos([0.333, 0.333, 0.334]),
  previaDocentes: previa({ yaMigrados: 39 }),
  censo: [cursoCon('c1', [{ vigente: true }])],
};

const buscar = (cs: Cimiento[], id: IdCimiento): Cimiento => {
  const c = cs.find((x) => x.id === id);
  assert.ok(c, `falta el cimiento ${id}`);
  return c;
};

/* ── «No se pudo medir» nunca es «está vacío» ───────────────────────────── */

test('un catálogo ilegible sale como desconocido, no como catálogo vacío', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, catalogo: null });
  const m = buscar(cs, 'materias');
  assert.equal(m.estado, 'desconocido');
  assert.match(m.detalle, /No se pudo consultar/);
  // Y sobre todo: no ofrece correr nada mientras no se sepa qué hay.
  assert.match(m.siguiente ?? '', /no corras ningún migrador/);
});

test('unos periodos ilegibles no se cuentan como cero periodos', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, periodos: null });
  const p = buscar(cs, 'periodos');
  assert.equal(p.estado, 'desconocido');
  assert.doesNotMatch(p.detalle, /no tiene ningún periodo/);
});

test('sin censo ni vista previa, quién da cada curso queda en desconocido', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, censo: null, previaDocentes: null });
  assert.equal(buscar(cs, 'docentes').estado, 'desconocido');
});

test('la portada avisa de que se quedó corta cuando algo no se pudo medir', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, catalogo: null });
  const portada = portadaDelEspinazo(cs);
  assert.equal(portada.incompleto, true);
  assert.match(portada.frase, /no es un «todo listo»/);
});

/* ── El defecto que apagaba el aula ─────────────────────────────────────── */

test('el censo manda sobre la vista previa, porque es el dato exacto', () => {
  // La vista previa diría que todo está migrado; el censo ve que las
  // asignaciones están vencidas, que es exactamente el caso de la suplente.
  const cs = medirEspinazo({
    ...TODO_BIEN,
    previaDocentes: previa({ yaMigrados: 39 }),
    censo: [cursoCon('c1', [{ vigente: false }]), cursoCon('c2', [{ vigente: true }])],
  });
  const d = buscar(cs, 'docentes');
  assert.equal(d.estado, 'parcial');
  assert.match(d.detalle, /1 de 2 cursos/);
  assert.match(d.detalle, /vencida/);
});

test('un curso sin ninguna asignación dice que su maestro entra y no ve nada', () => {
  const cs = medirEspinazo({
    ...TODO_BIEN,
    censo: [cursoCon('c1', []), cursoCon('c2', [])],
  });
  const d = buscar(cs, 'docentes');
  assert.equal(d.estado, 'pendiente');
  assert.match(d.consecuencia ?? '', /aula y la encuentra vacía/);
});

test('un curso que no se pudo consultar no cuenta como curso sin maestro', () => {
  const r = resumirCenso([
    cursoCon('c1', [{ vigente: true }]),
    cursoCon('c2', [], 'La red se cayó'),
    cursoCon('c3', []),
  ]);
  assert.deepEqual(r, {
    cursos: 3,
    conMaestroVigente: 1,
    sinNadie: 1,
    soloVencidos: 0,
    ilegibles: 1,
    asignacionesVigentes: 1,
  });
});

test('el censo cuenta las asignaciones vigentes, no las filas', () => {
  // Un curso con titular y auxiliar son dos asignaciones y un solo curso.
  const r = resumirCenso([
    cursoCon('c1', [{ vigente: true }, { vigente: true }, { vigente: false }]),
  ]);
  assert.equal(r.conMaestroVigente, 1);
  assert.equal(r.asignacionesVigentes, 2);
});

test('sin censo, los cursos con titular anotado y sin fila salen como el problema', () => {
  // Es el §0.1 del plan medido con una sola consulta, antes de gastar 39.
  const cs = medirEspinazo({
    ...TODO_BIEN,
    censo: null,
    previaDocentes: previa({ seCrearian: 39, yaMigrados: 0 }),
  });
  const d = buscar(cs, 'docentes');
  assert.equal(d.estado, 'pendiente');
  assert.match(d.detalle, /39 cursos tienen maestro anotado/);
  assert.match(d.consecuencia ?? '', /entran y no ven nada/);
});

/* ── Pesos ──────────────────────────────────────────────────────────────── */

test('unos pesos que no cuadran dicen qué boleta se rompe, no solo la cifra', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, periodos: periodos([0.333, 0.333]) });
  const p = buscar(cs, 'periodos');
  assert.equal(p.estado, 'parcial');
  assert.match(p.detalle, /66,6 %|66.6 %/);
  assert.match(p.consecuencia ?? '', /NO se calcula/);
  // La de periodo sí sale: decir que se rompe todo sería mentir al revés.
  assert.match(p.consecuencia ?? '', /boletas de periodo sí salen/);
});

test('cero periodos bloquea la captura, y se dice con esas palabras', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, periodos: periodos([]) });
  const p = buscar(cs, 'periodos');
  assert.equal(p.estado, 'pendiente');
  assert.match(p.consecuencia ?? '', /ningún maestro puede guardar una calificación/);
});

test('sin ciclo escolar los periodos quedan bloqueados, no pendientes', () => {
  // Pendiente invitaría a crear algo que no se puede crear todavía.
  const cs = medirEspinazo({ ...TODO_BIEN, hayCiclo: false, periodos: null });
  const p = buscar(cs, 'periodos');
  assert.equal(p.estado, 'bloqueado');
  assert.match(p.detalle, /ningún ciclo escolar/);
});

/* ── Materias ───────────────────────────────────────────────────────────── */

test('cursos sin materia dejan el catálogo a medias aunque haya materias', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, catalogo: catalogo(20, 39) });
  const m = buscar(cs, 'materias');
  assert.equal(m.estado, 'parcial');
  assert.match(m.detalle, /39 cursos siguen sin materia/);
});

test('el catálogo vacío nombra cuántos cursos hay esperando', () => {
  const cs = medirEspinazo({ ...TODO_BIEN, catalogo: catalogo(0, 39), cursosDelPlantel: 39 });
  const m = buscar(cs, 'materias');
  assert.equal(m.estado, 'pendiente');
  assert.match(m.detalle, /39 cursos/);
});

/* ── La portada ─────────────────────────────────────────────────────────── */

test('con todo en pie, la portada lo dice sin cifras de miedo', () => {
  const portada = portadaDelEspinazo(medirEspinazo(TODO_BIEN));
  assert.equal(portada.listos, 3);
  assert.equal(portada.total, 3);
  assert.equal(portada.loGrave, null);
  assert.match(portada.frase, /está montado/);
});

test('la portada saca a flote lo del aula antes que lo demás', () => {
  // Tres problemas a la vez: el que se enseña grande es el que apaga el aula,
  // porque es el que deja a siete maestros sin poder trabajar hoy.
  const cs = medirEspinazo({
    catalogo: catalogo(0, 39),
    cursosDelPlantel: 39,
    hayCiclo: true,
    periodos: periodos([]),
    previaDocentes: previa({ seCrearian: 39 }),
    censo: null,
  });
  const portada = portadaDelEspinazo(cs);
  assert.equal(portada.listos, 0);
  assert.match(portada.loGrave ?? '', /entran y no ven nada/);
  // Y la frase junta las tres medidas, que es lo que se lee de un vistazo.
  assert.match(portada.frase, /catálogo está vacío/);
  assert.match(portada.frase, /ningún periodo/);
  assert.match(portada.frase, /39 cursos tienen maestro anotado/);
});
