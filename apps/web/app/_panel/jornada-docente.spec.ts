/**
 * «Mi jornada» del maestro, comprobada.
 *
 * Lo que esta portada puede decir mal, y por qué cada prueba existe:
 *
 *   1. Contar como «entró» a quien solo tiene un paso descartado por el motor, o
 *      como «falta» a quien se dio de baja.
 *   2. Pintar en rojo a las 6:40 de la mañana a quien todavía puede llegar a tiempo.
 *   3. Gritar «lector caído» un día de puente, o con un grupo de tres alumnos.
 *
 * Los `as unknown as` viven solo en la fábrica `paso`: `MarcajeAsistencia` arrastra
 * al alumno, su persona y su grupo, y `construirPase` no mira ninguno.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  ClasificacionPaso,
  JornadaDelPlantel,
  MarcajeAsistencia,
  NivelEscolar,
} from '@escuela/dominio';

import {
  MINIMO_PARA_SOSPECHAR,
  armarJornada,
  fraseDePendientes,
  cierreDeEntrada,
  motivoValido,
  pasaElFiltro,
  pintaDeEstado,
  sePuedeMarcarPresente,
  sospechaDeLector,
  textoDeResultado,
  yaCerroLaEntrada,
  type AlumnoEnLista,
  type GrupoDeLaJornada,
} from './jornada-docente';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

function alumno(id: string, grupoId: string, grupo: string, d: Partial<AlumnoEnLista> = {}): AlumnoEnLista {
  return {
    id,
    nombre: d.nombre ?? `Alumno ${id}`,
    activo: d.activo ?? true,
    nivel: d.nivel ?? 'PRIMARIA',
    grupoId,
    grupo,
  };
}

function paso(
  alumnoId: string,
  ocurrioEn: string,
  sentido: 'ENTRADA' | 'SALIDA',
  clasificacion: ClasificacionPaso | null = null,
): MarcajeAsistencia {
  return { id: `m-${alumnoId}-${ocurrioEn}`, alumnoId, ocurrioEn, sentido, clasificacion } as unknown as MarcajeAsistencia;
}

const jornada = (niveles: Array<[NivelEscolar, string]>): JornadaDelPlantel =>
  ({
    zona: 'America/Mexico_City',
    niveles: niveles.map(([nivel, entradaHasta]) => ({
      nivel,
      entradaDesde: '06:30',
      entradaHasta,
      antiPassbackMin: 0,
      configurada: true,
      actualizadoEn: null,
    })),
  }) as JornadaDelPlantel;

/** Un grupo ya armado, para probar la sospecha del lector sin pasar por los marcajes. */
function grupo(id: string, esperados: number, conEntrada: number, descartados = 0): GrupoDeLaJornada {
  return {
    id,
    nombre: id,
    nivel: 'PRIMARIA',
    esperados,
    conEntrada,
    sinRegistro: esperados - conEntrada - descartados,
    retardos: 0,
    descartados,
    alumnos: [],
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Quién entró y quién no
   ══════════════════════════════════════════════════════════════════════════ */

test('cuenta por grupo y en total: entraron, sin entrar y retardos', () => {
  const alumnos = [
    alumno('a1', 'g1', '1o A'),
    alumno('a2', 'g1', '1o A'),
    alumno('a3', 'g1', '1o A'),
    alumno('b1', 'g2', '2o B'),
    alumno('b2', 'g2', '2o B'),
  ];
  const marcajes = [
    paso('a1', '2026-12-11T13:40:00Z', 'ENTRADA', 'ENTRADA'),
    paso('a2', '2026-12-11T14:20:00Z', 'ENTRADA', 'RETARDO'),
    paso('b1', '2026-12-11T13:50:00Z', 'ENTRADA', 'ENTRADA'),
  ];
  const j = armarJornada(alumnos, marcajes);
  assert.equal(j.alumnos, 5);
  assert.equal(j.conEntrada, 3);
  assert.equal(j.sinEntrada, 2);
  assert.equal(j.retardos, 1);
  const g1 = j.grupos.find((g) => g.id === 'g1')!;
  assert.deepEqual(
    [g1.esperados, g1.conEntrada, g1.sinRegistro, g1.retardos],
    [3, 2, 1, 1],
  );
});

test('los alumnos de baja no son faltas: ni cuentan ni salen', () => {
  const alumnos = [alumno('a1', 'g1', '1o A'), alumno('a2', 'g1', '1o A', { activo: false })];
  const j = armarJornada(alumnos, []);
  assert.equal(j.alumnos, 1);
  assert.equal(j.grupos[0]!.alumnos.length, 1);
});

test('un paso descartado por el motor no es entrada, pero tampoco es una falta', () => {
  const j = armarJornada(
    [alumno('a1', 'g1', '1o A')],
    [paso('a1', '2026-12-11T13:40:00Z', 'ENTRADA', 'NINGUNA')],
  );
  assert.equal(j.conEntrada, 0);
  assert.equal(j.sinEntrada, 1);
  assert.equal(j.grupos[0]!.sinRegistro, 0);
  assert.equal(j.grupos[0]!.descartados, 1);
});

test('dentro del grupo, quien pide atención va primero y los que entraron, por nombre', () => {
  const alumnos = [
    alumno('a1', 'g1', '1o A', { nombre: 'Zoe' }),
    alumno('a2', 'g1', '1o A', { nombre: 'Ana' }),
    alumno('a3', 'g1', '1o A', { nombre: 'Bruno' }),
  ];
  const marcajes = [
    paso('a1', '2026-12-11T13:40:00Z', 'ENTRADA', 'ENTRADA'),
    paso('a2', '2026-12-11T13:41:00Z', 'ENTRADA', 'ENTRADA'),
  ];
  const nombres = armarJornada(alumnos, marcajes).grupos[0]!.alumnos.map((f) => f.alumno);
  assert.deepEqual(nombres, ['Bruno', 'Ana', 'Zoe']);
});

test('un maestro sin alumnos no inventa cifras', () => {
  const j = armarJornada([], []);
  assert.deepEqual([j.alumnos, j.conEntrada, j.sinEntrada, j.grupos.length], [0, 0, 0, 0]);
});

/* ══════════════════════════════════════════════════════════════════════════
   La hora de cierre
   ══════════════════════════════════════════════════════════════════════════ */

test('el cierre es el del nivel más temprano de los que tiene delante', () => {
  const j = jornada([
    ['PRIMARIA', '08:00'],
    ['SECUNDARIA', '07:15'],
    ['PREPARATORIA', '07:15'],
    ['UNIVERSIDAD', '07:30'],
  ]);
  assert.equal(cierreDeEntrada(j, ['PRIMARIA']), '08:00');
  assert.equal(cierreDeEntrada(j, ['PRIMARIA', 'SECUNDARIA']), '07:15');
  assert.equal(cierreDeEntrada(j, ['UNIVERSIDAD', null]), '07:30');
});

test('sin jornada, sin nivel o con una hora ilegible no hay cierre', () => {
  assert.equal(cierreDeEntrada(null, ['PRIMARIA']), null);
  assert.equal(cierreDeEntrada(jornada([['PRIMARIA', '08:00']]), []), null);
  assert.equal(cierreDeEntrada(jornada([['PRIMARIA', 'tarde']]), ['PRIMARIA']), null);
});

test('ya cerró la entrada solo cuando la hora del colegio pasó el cierre; sin cierre no se sabe', () => {
  // 12:30 UTC = 6:30 a. m. en la Ciudad de México (invierno, UTC-6).
  assert.equal(yaCerroLaEntrada('08:00', new Date('2026-12-11T12:30:00Z')), false);
  assert.equal(yaCerroLaEntrada('08:00', new Date('2026-12-11T14:00:00Z')), true);
  assert.equal(yaCerroLaEntrada('08:00', new Date('2026-12-11T14:01:00Z')), true);
  assert.equal(yaCerroLaEntrada(null, new Date('2026-12-11T14:00:00Z')), null);
});

/* ══════════════════════════════════════════════════════════════════════════
   El color de cada estado
   ══════════════════════════════════════════════════════════════════════════ */

test('«sin registro» solo es rojo con la entrada cerrada; antes, o sin saberlo, es «aún no entra»', () => {
  assert.deepEqual(pintaDeEstado('FALTA', true), { texto: 'Sin registro', tono: 'denegado' });
  assert.deepEqual(pintaDeEstado('FALTA', false), { texto: 'Aún no entra', tono: 'silencioso' });
  assert.deepEqual(pintaDeEstado('FALTA', null), { texto: 'Aún no entra', tono: 'silencioso' });
});

test('un paso sin veredicto del motor no se pinta como retardo ni como falta: entró', () => {
  assert.equal(pintaDeEstado('SIN_CLASIFICAR', true).tono, 'permitido');
  assert.equal(pintaDeEstado('RETARDO', true).tono, 'retardo');
  assert.equal(pintaDeEstado('DESCARTADO', true).tono, 'silencioso');
});

/* ══════════════════════════════════════════════════════════════════════════
   ¿Lector callado?
   ══════════════════════════════════════════════════════════════════════════ */

test('antes del cierre, o sin saber la hora, nunca se alarma', () => {
  const g = [grupo('a', 20, 0), grupo('b', 20, 18)];
  assert.deepEqual(sospechaDeLector(g, false), { tipo: 'NINGUNO' });
  assert.deepEqual(sospechaDeLector(g, null), { tipo: 'NINGUNO' });
});

test('un grupo entero sin pasos mientras los demás sí registran: lector callado', () => {
  const v = sospechaDeLector([grupo('a', 20, 0), grupo('b', 20, 18), grupo('c', 15, 14)], true);
  assert.equal(v.tipo, 'GRUPOS_CALLADOS');
  if (v.tipo === 'GRUPOS_CALLADOS') assert.deepEqual(v.grupos.map((g) => g.id), ['a']);
});

test('con un paso descartado el torniquete habló: ese grupo no está callado', () => {
  assert.deepEqual(sospechaDeLector([grupo('a', 20, 0, 3), grupo('b', 20, 18)], true), { tipo: 'NINGUNO' });
});

test(`un grupo de menos de ${MINIMO_PARA_SOSPECHAR} alumnos no se señala: con cuatro, faltar los cuatro es normal`, () => {
  assert.deepEqual(sospechaDeLector([grupo('a', MINIMO_PARA_SOSPECHAR - 1, 0), grupo('b', 20, 18)], true), {
    tipo: 'NINGUNO',
  });
});

test('si ningún grupo registró, o en el resto no entró ni la mitad, no se distingue de un día sin clases', () => {
  assert.deepEqual(sospechaDeLector([grupo('a', 20, 0), grupo('b', 20, 0)], true), { tipo: 'SIN_SENAL' });
  assert.deepEqual(sospechaDeLector([grupo('a', 20, 0), grupo('b', 20, 6)], true), { tipo: 'SIN_SENAL' });
});

test('todo normal: nadie callado', () => {
  assert.deepEqual(sospechaDeLector([grupo('a', 20, 19), grupo('b', 20, 18)], true), { tipo: 'NINGUNO' });
  assert.deepEqual(sospechaDeLector([], true), { tipo: 'NINGUNO' });
});

/* ══════════════════════════════════════════════════════════════════════════
   El filtro
   ══════════════════════════════════════════════════════════════════════════ */

test('«sin entrar» incluye al del paso descartado: tampoco consta que entrara', () => {
  const [a, b, c, d] = armarJornada(
    [alumno('a1', 'g', 'G'), alumno('a2', 'g', 'G'), alumno('a3', 'g', 'G'), alumno('a4', 'g', 'G')],
    [
      paso('a2', '2026-12-11T13:40:00Z', 'ENTRADA', 'NINGUNA'),
      paso('a3', '2026-12-11T13:41:00Z', 'ENTRADA', 'RETARDO'),
      paso('a4', '2026-12-11T13:42:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  ).grupos[0]!.alumnos;
  const sinEntrar = [a, b, c, d].filter((f) => pasaElFiltro(f!, 'sin-entrar')).map((f) => f!.id);
  assert.deepEqual(sinEntrar.sort(), ['a1', 'a2']);
  assert.deepEqual([a, b, c, d].filter((f) => pasaElFiltro(f!, 'con-retardo')).map((f) => f!.id), ['a3']);
  assert.equal([a, b, c, d].filter((f) => pasaElFiltro(f!, 'todos')).length, 4);
});

/* ── La línea bajo el titular ──────────────────────────────────────────── */

test('la frase: antes del cierre es una espera con su hora; después es «sin registro de entrada»', () => {
  assert.equal(
    fraseDePendientes(88, 0, false, '07:15'),
    'Faltan 88 por entrar. La entrada cierra a las 7:15 a.m.',
  );
  assert.equal(fraseDePendientes(1, 0, false, '07:15'), 'Falta 1 por entrar. La entrada cierra a las 7:15 a.m.');
  assert.equal(fraseDePendientes(31, 8, true, '07:15'), '31 alumnos sin registro de entrada · 8 entraron tarde.');
  assert.equal(fraseDePendientes(1, 1, true, '07:15'), '1 alumno sin registro de entrada · 1 entró tarde.');
});

test('la frase: si todos entraron lo dice, y sin la hora del cierre no inventa una', () => {
  assert.equal(fraseDePendientes(0, 0, true, '07:15'), 'Todos tus alumnos ya entraron.');
  assert.equal(fraseDePendientes(0, 3, false, null), 'Todos tus alumnos ya entraron · 3 entraron tarde.');
  assert.equal(fraseDePendientes(5, 0, null, null), 'Faltan 5 por entrar.');
});

/* ── «Marcar presente» ─────────────────────────────────────────────────── */

test('solo se ofrece marcar presente a quien no tiene paso o a quien el lector descartó', () => {
  assert.equal(sePuedeMarcarPresente('FALTA'), true);
  assert.equal(sePuedeMarcarPresente('DESCARTADO'), true);
  for (const e of ['RETARDO', 'PRESENTE', 'SIN_CLASIFICAR', 'MARCADO_A_MANO', 'SIN_ENTRADA'] as const) {
    assert.equal(sePuedeMarcarPresente(e), false, e);
  }
});

test('el motivo pide al menos tres letras, sin contar espacios', () => {
  assert.equal(motivoValido(''), false);
  assert.equal(motivoValido('  x '), false);
  assert.equal(motivoValido('lector'), true);
});

test('un alumno marcado a mano se lee «Entrada a mano» en verde, con la hora del registro y no como llegada', () => {
  assert.deepEqual(pintaDeEstado('MARCADO_A_MANO', true), { texto: 'Entrada a mano', tono: 'permitido' });
  const j = armarJornada(
    [alumno('a1', 'g1', '3o A')],
    [{ ...paso('a1', '2026-09-07T16:35:00.000Z', 'ENTRADA'), origen: 'MANUAL' } as unknown as MarcajeAsistencia],
  );
  assert.equal(j.conEntrada, 1);
  assert.equal(j.sinEntrada, 0);
  assert.equal(j.grupos[0]!.alumnos[0]!.aMano, true);
});

test('lo que se le dice al maestro: entró y se avisó, ya lo tenía, o no se registró', () => {
  assert.equal(
    textoDeResultado('Ana', { creados: 1, yaTenianPaso: 0, familiasAvisadas: 1 }),
    'Ana quedó presente. Se avisó a su familia.',
  );
  assert.equal(
    textoDeResultado('Ana', { creados: 1, yaTenianPaso: 0, familiasAvisadas: 0 }),
    'Ana quedó presente.',
  );
  assert.equal(
    textoDeResultado('Ana', { creados: 0, yaTenianPaso: 1, familiasAvisadas: 0 }),
    'Ana ya tenía registro de hoy: no se duplicó.',
  );
  assert.equal(textoDeResultado('Ana', { creados: 0, yaTenianPaso: 0, familiasAvisadas: 0 }), 'No se registró a Ana.');
});
