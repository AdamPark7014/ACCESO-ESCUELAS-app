/**
 * «¿Quién faltó hoy en mi grupo?», comprobado — desde el lado del maestro.
 *
 * Esta pieza decide **quién sale como falta** en la única pantalla desde la
 * que un maestro puede marcar asistencia a mano. Lo que puede decir mal, y lo
 * que cuesta cada cosa:
 *
 *   1. **Confundir `MARCADO_A_MANO` con `PRESENTE`.** Son lo mismo para la
 *      pregunta «¿vino?» y cosas distintas para «¿a qué hora?». Un manual lo
 *      tecleó una persona al final de la jornada: su `ocurrioEn` es una
 *      convención. Si `horaObservada` se pierde por el camino, la pantalla
 *      imprime «llegó a las 10:35» sobre algo que solo significa «el maestro
 *      lo tecleó a las 10:35», y eso acaba en el expediente de un niño.
 *   2. **Elegir mal cuál de los pasos es «su entrada».** Un descartado no
 *      puede tapar a la entrada buena, y un `null` —que nadie ha juzgado— no
 *      se salta: saltarlo sería la pantalla decidiendo qué paso vale.
 *   3. **Gritar «lector muerto» donde no lo hay, o callárselo donde sí.** Un
 *      torniquete caído se ve igual que un grupo que no vino. Confundirlos son
 *      veinte llamadas a veinte familias.
 *
 * Los `as unknown as` viven solo en la fábrica `paso`: `MarcajeAsistencia`
 * arrastra el alumno, su persona y su grupo, y `construirPaseDocente` no mira
 * ninguno de los tres —los alumnos se los da la matrícula—.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { ClasificacionPaso, NivelEscolar, OrigenMarcaje } from '@escuela/dominio';
import type { MarcajeConOrigen, PeriodoDelCiclo } from '../../../lib/api';

import {
  DIAS_DE_URGENCIA,
  DIAS_DE_VENCIMIENTO,
  ETIQUETA_ESTADO,
  capturaDelCurso,
  construirPaseDocente,
  diaDelDocente,
  periodoParaCapturar,
  resumirGrupo,
  sospechaDeLector,
  tareasQueVencen,
  type AlumnoDelGrupo,
  type EstadoDelDia,
  type FilaDelPase,
  type ResumenDelGrupo,
} from './mi-jornada';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

function alumno(id: string, d: Partial<AlumnoDelGrupo> = {}): AlumnoDelGrupo {
  return {
    id,
    nombre: d.nombre ?? `Alumno ${id}`,
    activo: d.activo ?? true,
    grupoId: d.grupoId === undefined ? 'g-1' : d.grupoId,
    grupo: d.grupo ?? '3o Primaria B',
  };
}

function paso(
  alumnoId: string,
  ocurrioEn: string,
  sentido: 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO',
  clasificacion: ClasificacionPaso | null = null,
  extra: { origen?: OrigenMarcaje; motivo?: string | null; registradoPorId?: string | null } = {},
): MarcajeConOrigen {
  return {
    id: `m-${alumnoId}-${ocurrioEn}-${sentido}`,
    alumnoId,
    ocurrioEn,
    sentido,
    clasificacion,
    ...extra,
  } as unknown as MarcajeConOrigen;
}

/** El pase de un solo alumno, para las pruebas de estado. */
function unaFila(marcajes: MarcajeConOrigen[]): FilaDelPase {
  return construirPaseDocente([alumno('a1')], marcajes)[0]!;
}

/** Un grupo ya resumido, para las pruebas del lector. */
function grupo(id: string, d: Partial<ResumenDelGrupo> = {}): ResumenDelGrupo {
  const esperados = d.esperados ?? 20;
  const presentes = d.presentes ?? esperados;
  const descartados = d.descartados ?? 0;
  return {
    grupoId: id,
    grupo: d.grupo ?? `Grupo ${id}`,
    esperados,
    presentes,
    faltas: d.faltas ?? esperados - presentes - descartados,
    retardos: d.retardos ?? 0,
    aMano: d.aMano ?? 0,
    sinClasificar: d.sinClasificar ?? 0,
    descartados,
    porcentaje: esperados === 0 ? null : (presentes / esperados) * 100,
  };
}

function periodo(d: Partial<PeriodoDelCiclo> & { nombre: string }): PeriodoDelCiclo {
  return {
    id: `p-${d.nombre}`,
    orden: d.orden ?? 1,
    inicia: d.inicia ?? '2026-08-01',
    termina: d.termina ?? '2026-11-30',
    peso: d.peso ?? 0.333,
    cerradoEn: d.cerradoEn ?? null,
    claveCanonica: d.claveCanonica ?? true,
    boletas: d.boletas ?? 0,
    ...d,
  } as PeriodoDelCiclo;
}

/* ══════════════════════════════════════════════════════════════════════════
   Los siete estados. Solo uno de ellos es «faltó».
   ══════════════════════════════════════════════════════════════════════════ */

test('un alumno sin un solo paso sale como falta, y es a quien se le puede marcar a mano', () => {
  const f = unaFila([]);
  assert.equal(f.estado, 'FALTA');
  assert.equal(f.marcable, true);
  assert.equal(f.entradaIso, null);
  assert.equal(f.horaObservada, false);
});

test('un alumno dado de baja no es falta de nadie: no sale en el pase', () => {
  const filas = construirPaseDocente([alumno('a1', { activo: false })], []);
  assert.deepEqual(filas, []);
});

test('el paso que el motor selló como entrada sale presente y con su hora', () => {
  const f = unaFila([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA')]);
  assert.equal(f.estado, 'PRESENTE');
  assert.equal(f.entradaIso, '2026-09-08T13:40:00Z');
  assert.equal(f.horaObservada, true);
  assert.equal(f.aMano, null);
});

test('un retardo se dice retardo: no se disuelve en «presente»', () => {
  assert.equal(unaFila([paso('a1', '2026-09-08T14:20:00Z', 'ENTRADA', 'RETARDO')]).estado, 'RETARDO');
});

test('un paso del torniquete que nadie ha juzgado no es ni puntual ni tarde', () => {
  const f = unaFila([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', null)]);
  assert.equal(f.estado, 'SIN_CLASIFICAR');
  // La hora sí la vio una máquina: se puede imprimir. Lo que falta es el veredicto.
  assert.equal(f.horaObservada, true);
});

test('una entrada que el motor descartó no es presencia, y sigue siendo marcable', () => {
  const f = unaFila([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'NINGUNA')]);
  assert.equal(f.estado, 'DESCARTADO');
  assert.equal(f.marcable, true);
});

test('con salida y sin entrada consta que estuvo, no desde cuándo', () => {
  const f = unaFila([paso('a1', '2026-09-08T20:00:00Z', 'SALIDA', 'SALIDA')]);
  assert.equal(f.estado, 'SIN_ENTRADA');
  assert.equal(f.entradaIso, null);
  // No consta la hora de llegada, pero tampoco es un candidato a marcar: ya
  // hay un paso suyo y el servidor devolvería «ya lo tenía».
  assert.equal(f.marcable, false);
});

/* ── Lo tecleado por una persona no es lo observado por una máquina ────── */

test('lo que el maestro marcó a mano sale «marcado a mano», nunca «presente»', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, { origen: 'MANUAL', motivo: 'lector caído' }),
  ]);
  assert.equal(f.estado, 'MARCADO_A_MANO');
  assert.notEqual(f.estado, 'PRESENTE' as EstadoDelDia);
});

test('a un marcaje manual no se le imprime la hora: nadie la observó', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, { origen: 'MANUAL' }),
  ]);
  // `entradaIso` viaja —hace falta para auditar—, pero `horaObservada` es lo
  // que la pantalla mira antes de escribir «llegó a las 10:35».
  assert.equal(f.entradaIso, '2026-09-08T16:35:00Z');
  assert.equal(f.horaObservada, false);
});

test('un manual con clasificación pegada sigue siendo manual: el origen manda', () => {
  // El servidor no le pone veredicto nunca, pero si algún día lo hiciera —o si
  // una importación viniera sellada— el origen tiene que seguir ganando: la
  // hora sigue sin ser una observación.
  const f = unaFila([
    paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', 'ENTRADA', { origen: 'MANUAL' }),
  ]);
  assert.equal(f.estado, 'MARCADO_A_MANO');
  assert.equal(f.horaObservada, false);
});

test('un marcaje importado tampoco mide puntualidad', () => {
  const f = unaFila([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', null, { origen: 'IMPORTADO' })]);
  assert.equal(f.estado, 'MARCADO_A_MANO');
  assert.equal(f.horaObservada, false);
});

test('un marcaje sin columna `origen` se lee como torniquete: un servidor viejo no miente', () => {
  // Las 22 802 filas sembradas son anteriores a la migración y llegan sin
  // `origen`. Leerlas como manuales las sacaría a todas de la puntualidad.
  const f = unaFila([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA')]);
  assert.equal(f.estado, 'PRESENTE');
  assert.equal(f.horaObservada, true);
});

test('quién lo marcó y por qué viajan en la fila, que es lo que hay que poder enseñar', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, {
      origen: 'MANUAL',
      motivo: 'El lector de la puerta 2 no leyó en toda la mañana',
      registradoPorId: 'u-77',
    }),
  ]);
  assert.deepEqual(f.aMano, {
    motivo: 'El lector de la puerta 2 no leyó en toda la mañana',
    registradoPorId: 'u-77',
  });
});

test('un manual sin motivo guardado no inventa uno', () => {
  const f = unaFila([paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, { origen: 'MANUAL' })]);
  assert.deepEqual(f.aMano, { motivo: null, registradoPorId: null });
});

/* ── Cuál de sus pasos es «su entrada» ─────────────────────────────────── */

test('un paso descartado no le pone un retardo a quien entró bien después', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T13:30:00Z', 'ENTRADA', 'NINGUNA'),
    paso('a1', '2026-09-08T13:45:00Z', 'ENTRADA', 'ENTRADA'),
  ]);
  assert.equal(f.estado, 'PRESENTE');
  assert.equal(f.entradaIso, '2026-09-08T13:45:00Z');
});

test('un paso sin juzgar NO se salta: saltarlo sería decidir por el motor', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T13:45:00Z', 'ENTRADA', null),
    paso('a1', '2026-09-08T14:17:00Z', 'ENTRADA', 'RETARDO'),
  ]);
  assert.equal(f.estado, 'SIN_CLASIFICAR');
  assert.equal(f.entradaIso, '2026-09-08T13:45:00Z');
});

test('cuando la única entrada está descartada, esa es la que se enseña', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T13:30:00Z', 'ENTRADA', 'NINGUNA'),
    paso('a1', '2026-09-08T20:00:00Z', 'SALIDA', 'SALIDA'),
  ]);
  assert.equal(f.estado, 'DESCARTADO');
  assert.equal(f.entradaIso, '2026-09-08T13:30:00Z');
});

test('los pasos llegan desordenados y aun así la entrada es la primera del día', () => {
  const f = unaFila([
    paso('a1', '2026-09-08T14:00:00Z', 'ENTRADA', 'RETARDO'),
    paso('a1', '2026-09-08T13:30:00Z', 'ENTRADA', 'ENTRADA'),
  ]);
  assert.equal(f.entradaIso, '2026-09-08T13:30:00Z');
  assert.equal(f.estado, 'PRESENTE');
});

test('los pasos de un alumno no se le cuelgan a otro', () => {
  const filas = construirPaseDocente(
    [alumno('a1', { nombre: 'Ana' }), alumno('a2', { nombre: 'Beto' })],
    [paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA')],
  );
  assert.equal(filas.find((f) => f.alumnoId === 'a1')!.estado, 'PRESENTE');
  assert.equal(filas.find((f) => f.alumnoId === 'a2')!.estado, 'FALTA');
});

test('a quien ya consta que vino no se le ofrece marcarlo otra vez', () => {
  const marcable = (m: MarcajeConOrigen[]) => unaFila(m).marcable;
  assert.equal(marcable([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA')]), false);
  assert.equal(marcable([paso('a1', '2026-09-08T14:20:00Z', 'ENTRADA', 'RETARDO')]), false);
  assert.equal(marcable([paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', null)]), false);
  assert.equal(
    marcable([paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, { origen: 'MANUAL' })]),
    false,
  );
});

test('lo que pide que el maestro haga algo sale arriba, y a igual estado por nombre', () => {
  const filas = construirPaseDocente(
    [
      alumno('a1', { nombre: 'Zoe' }),
      alumno('a2', { nombre: 'Ana' }),
      alumno('a3', { nombre: 'Beto' }),
    ],
    [
      paso('a2', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a3', '2026-09-08T14:20:00Z', 'ENTRADA', 'RETARDO'),
    ],
  );
  assert.deepEqual(
    filas.map((f) => f.alumno),
    ['Zoe', 'Beto', 'Ana'],
  );
});

test('los siete estados tienen etiqueta: ninguno sale en mayúsculas de enum', () => {
  const todos: EstadoDelDia[] = [
    'FALTA',
    'RETARDO',
    'MARCADO_A_MANO',
    'SIN_CLASIFICAR',
    'DESCARTADO',
    'SIN_ENTRADA',
    'PRESENTE',
  ];
  for (const e of todos) {
    assert.equal(typeof ETIQUETA_ESTADO[e], 'string');
    assert.notEqual(ETIQUETA_ESTADO[e], e);
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   El resumen del grupo. Un descartado no es presente ni falta.
   ══════════════════════════════════════════════════════════════════════════ */

test('un descartado no engorda ni los presentes ni las faltas', () => {
  const filas = construirPaseDocente(
    [alumno('a1'), alumno('a2'), alumno('a3')],
    [
      paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a2', '2026-09-08T13:41:00Z', 'ENTRADA', 'NINGUNA'),
    ],
  );
  const r = resumirGrupo('g-1', '3o B', filas);
  assert.equal(r.esperados, 3);
  assert.equal(r.presentes, 1);
  assert.equal(r.faltas, 1);
  assert.equal(r.descartados, 1);
  // La suma cierra por los tres, no por dos. Ese es el punto entero.
  assert.equal(r.presentes + r.faltas + r.descartados, r.esperados);
});

test('un marcado a mano cuenta como asistencia y se dice cuántos son', () => {
  const filas = construirPaseDocente(
    [alumno('a1'), alumno('a2')],
    [
      paso('a1', '2026-09-08T16:35:00Z', 'ENTRADA', null, { origen: 'MANUAL' }),
      paso('a2', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  );
  const r = resumirGrupo('g-1', '3o B', filas);
  assert.equal(r.presentes, 2);
  assert.equal(r.aMano, 1);
  assert.equal(r.faltas, 0);
});

test('con pasos sin clasificar, los retardos que se enseñan son un mínimo', () => {
  const filas = construirPaseDocente(
    [alumno('a1'), alumno('a2')],
    [
      paso('a1', '2026-09-08T14:20:00Z', 'ENTRADA', 'RETARDO'),
      paso('a2', '2026-09-08T14:25:00Z', 'ENTRADA', null),
    ],
  );
  const r = resumirGrupo('g-1', '3o B', filas);
  assert.equal(r.retardos, 1);
  assert.equal(r.sinClasificar, 1);
});

test('un grupo sin alumnos no tiene 0 % de asistencia: no tiene porcentaje', () => {
  assert.equal(resumirGrupo('g-1', 'Vacío', []).porcentaje, null);
});

test('el porcentaje se calcula sobre los esperados, descartados incluidos', () => {
  const filas = construirPaseDocente(
    [alumno('a1'), alumno('a2'), alumno('a3'), alumno('a4')],
    [
      paso('a1', '2026-09-08T13:40:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a2', '2026-09-08T13:41:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a3', '2026-09-08T13:42:00Z', 'ENTRADA', 'NINGUNA'),
    ],
  );
  assert.equal(resumirGrupo('g-1', '3o B', filas).porcentaje, 50);
});

/* ══════════════════════════════════════════════════════════════════════════
   ¿Lector muerto o grupo que no vino? La frontera.
   ══════════════════════════════════════════════════════════════════════════ */

test('con todos los grupos registrando no se avisa de nada', () => {
  const v = sospechaDeLector([grupo('g1'), grupo('g2')]);
  assert.equal(v.tipo, 'TODO_NORMAL');
});

test('un grupo mudo con el resto hablando es la firma de un lector caído', () => {
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 19 }),
  ]);
  assert.equal(v.tipo, 'GRUPOS_CALLADOS');
  assert.deepEqual(v.tipo === 'GRUPOS_CALLADOS' ? v.grupos.map((g) => g.grupoId) : [], ['g1']);
});

test('si ningún grupo registró, la pantalla no adivina: dice que no se puede distinguir', () => {
  // Puede ser un puente y puede ser el torniquete muerto. Con estos datos no
  // hay forma de saberlo, y decirlo vale más que dar veinte faltas por buenas.
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 0 }),
  ]);
  assert.equal(v.tipo, 'SIN_SEÑAL');
});

test('con un solo grupo callado tampoco hay con qué comparar', () => {
  const v = sospechaDeLector([grupo('g1', { esperados: 20, presentes: 0 })]);
  assert.equal(v.tipo, 'SIN_SEÑAL');
});

test('un grupo de dos no dispara la sospecha: con dos, faltaron dos', () => {
  const v = sospechaDeLector([
    grupo('chico', { esperados: 2, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 19 }),
  ]);
  assert.equal(v.tipo, 'TODO_NORMAL');
});

test('con tres alumnos ya se puede sospechar: es el mínimo, no el siguiente', () => {
  const v = sospechaDeLector([
    grupo('g1', { esperados: 3, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 19 }),
  ]);
  assert.equal(v.tipo, 'GRUPOS_CALLADOS');
});

test('si en el resto tampoco vino ni la mitad, huele a puente y no a avería', () => {
  // Gritar «lector muerto» un día de puente es ruido, y el ruido enseña a
  // ignorar el aviso justo para el día en que sea verdad.
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 9 }),
  ]);
  assert.equal(v.tipo, 'SIN_SEÑAL');
});

test('con la mitad justa del resto presente sí se avisa del grupo mudo', () => {
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 10 }),
  ]);
  assert.equal(v.tipo, 'GRUPOS_CALLADOS');
});

test('un grupo con pasos descartados NO está callado: el torniquete habló', () => {
  /* El defecto que cazó esta prueba. `sospechaDeLector` miraba `presentes === 0`
     y un grupo donde el motor descartó TODOS los pasos —anti-passback mal
     configurado, una puerta que marca fallido— tiene cero presentes y sin
     embargo registró. La pantalla le decía al maestro «ni un solo paso en este
     grupo»: falso, y lo manda a mirar un torniquete que funciona.

     `app/asistencia/_piezas/pase-de-lista.ts:403` (`gruposMudos`) ya lo tenía
     resuelto para dirección con `g.descartados === 0`. Aquí faltaba. */
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0, descartados: 20 }),
    grupo('g2', { esperados: 20, presentes: 19 }),
  ]);
  assert.equal(v.tipo, 'TODO_NORMAL');
});

test('con el otro grupo entero descartado tampoco se acusa al lector de g1', () => {
  // g2 habló —hubo pasos, aunque el motor los tirara—, así que g2 no está
  // callado. Pero de presencia real no hay nada en ninguna parte, y esa es la
  // frontera del 50 %: no es la firma de «un grupo mudo entre grupos
  // normales», es «hoy no vino nadie», que también pasa en un puente.
  const v = sospechaDeLector([
    grupo('g1', { esperados: 20, presentes: 0 }),
    grupo('g2', { esperados: 20, presentes: 0, descartados: 20 }),
  ]);
  assert.equal(v.tipo, 'SIN_SEÑAL');
});

test('sin grupos delante no hay nada que sospechar', () => {
  assert.equal(sospechaDeLector([]).tipo, 'TODO_NORMAL');
});

/* ══════════════════════════════════════════════════════════════════════════
   Contra qué periodo se captura
   ══════════════════════════════════════════════════════════════════════════ */

test('sin periodos dados de alta no se inventa uno: su nombre es la clave de la nota', () => {
  assert.equal(periodoParaCapturar([], '2026-09-08'), null);
});

test('se captura contra el periodo que contiene a hoy', () => {
  const p = periodoParaCapturar(
    [
      periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' }),
      periodo({ nombre: 'T2', inicia: '2026-12-01', termina: '2027-03-31' }),
    ],
    '2026-09-08',
  );
  assert.equal(p!.periodo.nombre, 'T1');
});

test('el primer día y el último del periodo siguen siendo suyos', () => {
  const uno = [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' })];
  assert.equal(periodoParaCapturar(uno, '2026-08-01')!.periodo.nombre, 'T1');
  assert.equal(periodoParaCapturar(uno, '2026-11-30')!.periodo.nombre, 'T1');
});

test('entre dos periodos se sigue capturando contra el último que empezó y sigue abierto', () => {
  const p = periodoParaCapturar(
    [
      periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-10-31' }),
      periodo({ nombre: 'T2', inicia: '2026-12-01', termina: '2027-03-31' }),
    ],
    '2026-11-15',
  );
  assert.equal(p!.periodo.nombre, 'T1');
  assert.equal(p!.diasParaCerrar, -15);
  assert.equal(p!.cerrado, false);
  // Su fecha pasó: no es «urgente», es «tarde». La pantalla lo dice distinto.
  assert.equal(p!.urgente, false);
});

test('con el periodo ya cerrado no queda a qué capturar, y se dice cerrado', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30', cerradoEn: '2026-12-01T10:00:00Z' })],
    '2026-09-08',
  );
  assert.equal(p!.cerrado, true);
  assert.equal(p!.urgente, false);
});

test('un periodo ya cerrado no se elige como caída cuando hoy queda fuera de todos', () => {
  const p = periodoParaCapturar(
    [
      periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-10-31', cerradoEn: '2026-11-05T10:00:00Z' }),
      periodo({ nombre: 'T2', inicia: '2026-12-01', termina: '2027-03-31' }),
    ],
    '2026-11-15',
  );
  assert.equal(p, null);
});

test('si el ciclo todavía no empieza no hay periodo abierto que ofrecer', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' })],
    '2026-07-15',
  );
  assert.equal(p, null);
});

test('a catorce días del cierre capturar deja de ser «algún día» y pasa a ser «ya»', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' })],
    '2026-11-16',
  );
  assert.equal(p!.diasParaCerrar, DIAS_DE_URGENCIA);
  assert.equal(p!.urgente, true);
});

test('a quince días todavía no se le grita al maestro', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' })],
    '2026-11-15',
  );
  assert.equal(p!.diasParaCerrar, DIAS_DE_URGENCIA + 1);
  assert.equal(p!.urgente, false);
});

test('el día del cierre cuenta cero días y sigue siendo urgente', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01', termina: '2026-11-30' })],
    '2026-11-30',
  );
  assert.equal(p!.diasParaCerrar, 0);
  assert.equal(p!.urgente, true);
});

test('un `termina` con hora completa se lee por su día, no por su zona', () => {
  const p = periodoParaCapturar(
    [periodo({ nombre: 'T1', inicia: '2026-08-01T00:00:00Z', termina: '2026-11-30T23:59:59Z' })],
    '2026-11-30',
  );
  assert.equal(p!.diasParaCerrar, 0);
});

/* ══════════════════════════════════════════════════════════════════════════
   Lo que vence
   ══════════════════════════════════════════════════════════════════════════ */

const cursoConTareas = (
  tareas: Array<{ id: string; titulo: string; venceEn: string | null; entregas?: number }>,
  d: { id?: string; nombre?: string; grupo?: { nombre: string } | null } = {},
) => ({
  id: d.id ?? 'c-1',
  nombre: d.nombre ?? 'Matemáticas',
  grupo: d.grupo === undefined ? { nombre: '3o B' } : d.grupo,
  tareas: tareas.map((t) => ({
    id: t.id,
    titulo: t.titulo,
    venceEn: t.venceEn,
    _count: { entregas: t.entregas ?? 0 },
  })),
});

test('una tarea sin fecha no vence, así que no hay nada que avisar', () => {
  const v = tareasQueVencen([cursoConTareas([{ id: 't1', titulo: 'Lectura', venceEn: null }])], '2026-09-08');
  assert.deepEqual(v, []);
});

test('lo que venció ayer va antes que lo que vence el viernes', () => {
  const v = tareasQueVencen(
    [
      cursoConTareas([
        { id: 't1', titulo: 'Viernes', venceEn: '2026-09-11' },
        { id: 't2', titulo: 'Vencida', venceEn: '2026-09-07' },
      ]),
    ],
    '2026-09-08',
  );
  assert.deepEqual(v.map((t) => t.titulo), ['Vencida', 'Viernes']);
  assert.equal(v[0]!.vencida, true);
  assert.equal(v[0]!.diasParaVencer, -1);
  assert.equal(v[1]!.vencida, false);
});

test('una tarea que venció hace un mes sigue saliendo: el sistema no aprende a olvidar', () => {
  const v = tareasQueVencen(
    [cursoConTareas([{ id: 't1', titulo: 'Vieja', venceEn: '2026-08-08' }])],
    '2026-09-08',
  );
  assert.equal(v.length, 1);
  assert.equal(v[0]!.diasParaVencer, -31);
});

test('lo que vence dentro de un mes no cabe en «esta semana»', () => {
  const v = tareasQueVencen(
    [cursoConTareas([{ id: 't1', titulo: 'Lejana', venceEn: '2026-10-08' }])],
    '2026-09-08',
  );
  assert.deepEqual(v, []);
});

test('el último día de la ventana entra; el siguiente ya no', () => {
  const dentro = tareasQueVencen(
    [cursoConTareas([{ id: 't1', titulo: 'Justa', venceEn: '2026-09-15' }])],
    '2026-09-08',
  );
  assert.equal(dentro.length, 1);
  assert.equal(dentro[0]!.diasParaVencer, DIAS_DE_VENCIMIENTO);
  const fuera = tareasQueVencen(
    [cursoConTareas([{ id: 't1', titulo: 'Justa', venceEn: '2026-09-16' }])],
    '2026-09-08',
  );
  assert.deepEqual(fuera, []);
});

test('la tarea sale con su curso y su grupo para que el maestro sepa cuál es', () => {
  const v = tareasQueVencen(
    [
      cursoConTareas([{ id: 't1', titulo: 'Fracciones', venceEn: '2026-09-09', entregas: 12 }], {
        id: 'c-9',
        nombre: 'Matemáticas II',
        grupo: { nombre: '2o A' },
      }),
    ],
    '2026-09-08',
  );
  assert.deepEqual(v[0], {
    id: 't1',
    titulo: 'Fracciones',
    cursoId: 'c-9',
    curso: 'Matemáticas II',
    grupo: '2o A',
    venceEn: '2026-09-09',
    diasParaVencer: 1,
    entregas: 12,
    vencida: false,
  });
});

test('un curso sin grupo no rompe la lista ni imprime «undefined»', () => {
  const v = tareasQueVencen(
    [cursoConTareas([{ id: 't1', titulo: 'Suelta', venceEn: '2026-09-09' }], { grupo: null })],
    '2026-09-08',
  );
  assert.equal(v[0]!.grupo, '—');
});

test('un curso sin tareas no aporta filas', () => {
  assert.deepEqual(tareasQueVencen([{ id: 'c-1', nombre: 'Cívica' }], '2026-09-08'), []);
});

test('dos tareas del mismo día se ordenan por título, no por el orden en que llegaron', () => {
  const v = tareasQueVencen(
    [
      cursoConTareas([
        { id: 't1', titulo: 'Zorro', venceEn: '2026-09-09' },
        { id: 't2', titulo: 'Ábaco', venceEn: '2026-09-09' },
      ]),
    ],
    '2026-09-08',
  );
  assert.deepEqual(v.map((t) => t.titulo), ['Ábaco', 'Zorro']);
});

/* ══════════════════════════════════════════════════════════════════════════
   ¿Abre hoy el colegio para MIS niveles?
   ══════════════════════════════════════════════════════════════════════════ */

const PRIMARIA: NivelEscolar[] = ['PRIMARIA'];
const SECUNDARIA: NivelEscolar[] = ['SECUNDARIA'];

test('un día no laborable de plantel entero cierra para cualquier maestro', () => {
  const d = diaDelDocente(
    '2026-09-16',
    [{ fecha: '2026-09-16', tipo: 'FESTIVO_OFICIAL', motivo: 'Independencia', nivel: null }],
    SECUNDARIA,
  );
  assert.deepEqual(d.noLaborable, {
    tipo: 'FESTIVO_OFICIAL',
    motivo: 'Independencia',
    nivel: null,
  });
});

test('el consejo técnico de preescolar no le quita el día al maestro de secundaria', () => {
  // Es la diferencia entre que un maestro se quede en casa y que no. Y al
  // revés: doscientos avisos de «su hijo no llegó» si el día se pierde.
  const d = diaDelDocente(
    '2026-09-25',
    [{ fecha: '2026-09-25', tipo: 'CONSEJO_TECNICO', motivo: null, nivel: 'PREESCOLAR' }],
    SECUNDARIA,
  );
  assert.equal(d.noLaborable, null);
});

test('el consejo técnico de preescolar sí se lo quita a quien da preescolar', () => {
  const d = diaDelDocente(
    '2026-09-25',
    [{ fecha: '2026-09-25', tipo: 'CONSEJO_TECNICO', motivo: null, nivel: 'PREESCOLAR' }],
    ['PREESCOLAR'],
  );
  assert.equal(d.noLaborable!.nivel, 'PREESCOLAR');
});

test('quien da en dos niveles y solo uno cierra ve ese cierre, con el nivel delante', () => {
  const d = diaDelDocente(
    '2026-09-25',
    [{ fecha: '2026-09-25', tipo: 'CONSEJO_TECNICO', motivo: 'CTE', nivel: 'PRIMARIA' }],
    ['PRIMARIA', 'SECUNDARIA'],
  );
  assert.equal(d.noLaborable!.nivel, 'PRIMARIA');
});

test('si el plantel entero cierra, eso gana al cierre de un solo nivel', () => {
  const d = diaDelDocente(
    '2026-09-25',
    [
      { fecha: '2026-09-25', tipo: 'CONSEJO_TECNICO', motivo: null, nivel: 'PRIMARIA' },
      { fecha: '2026-09-25', tipo: 'SUSPENSION', motivo: 'Contingencia', nivel: null },
    ],
    PRIMARIA,
  );
  assert.equal(d.noLaborable!.nivel, null);
  assert.equal(d.noLaborable!.tipo, 'SUSPENSION');
});

test('el día no laborable de otra fecha no se cuela en el de hoy', () => {
  const d = diaDelDocente(
    '2026-09-08',
    [{ fecha: '2026-09-16', tipo: 'FESTIVO_OFICIAL', motivo: null, nivel: null }],
    PRIMARIA,
  );
  assert.equal(d.noLaborable, null);
});

test('una fecha con hora pegada se compara por su día', () => {
  const d = diaDelDocente(
    '2026-09-16',
    [{ fecha: '2026-09-16T06:00:00Z', tipo: 'VACACIONES', motivo: null, nivel: null }],
    PRIMARIA,
  );
  assert.equal(d.noLaborable!.tipo, 'VACACIONES');
});

test('un sábado se marca como fin de semana aunque nadie lo haya dado de alta', () => {
  assert.equal(diaDelDocente('2026-09-12', [], PRIMARIA).finDeSemana, true);
  assert.equal(diaDelDocente('2026-09-13', [], PRIMARIA).finDeSemana, true);
});

test('un martes de clase no es ni fin de semana ni día no laborable', () => {
  const d = diaDelDocente('2026-09-08', [], PRIMARIA);
  assert.equal(d.finDeSemana, false);
  assert.equal(d.noLaborable, null);
  assert.equal(d.fecha, '2026-09-08');
});

/* ══════════════════════════════════════════════════════════════════════════
   Qué me falta por capturar
   ══════════════════════════════════════════════════════════════════════════ */

const CURSO = { id: 'c-1', nombre: 'Matemáticas', grupo: '3o B' };

test('un alumno de baja no cuenta entre las calificaciones que faltan', () => {
  const c = capturaDelCurso(
    CURSO,
    [alumno('a1'), alumno('a2', { activo: false })],
    [],
    'T1',
  );
  assert.equal(c.esperados, 1);
  assert.equal(c.faltan, 1);
  assert.deepEqual(c.pendientes.map((p) => p.alumnoId), ['a1']);
});

test('una calificación de otro periodo no tapa la que falta en este', () => {
  const c = capturaDelCurso(
    CURSO,
    [alumno('a1')],
    [{ alumnoId: 'a1', cursoId: 'c-1', periodo: 'T1' }],
    'T2',
  );
  assert.equal(c.faltan, 1);
});

test('una calificación de otro curso tampoco cuenta como capturada', () => {
  const c = capturaDelCurso(
    CURSO,
    [alumno('a1')],
    [{ alumnoId: 'a1', cursoId: 'c-9', periodo: 'T1' }],
    'T1',
  );
  assert.equal(c.faltan, 1);
});

test('con todo capturado no queda nadie pendiente', () => {
  const c = capturaDelCurso(
    CURSO,
    [alumno('a1'), alumno('a2')],
    [
      { alumnoId: 'a1', cursoId: 'c-1', periodo: 'T1' },
      { alumnoId: 'a2', cursoId: 'c-1', periodo: 'T1' },
    ],
    'T1',
  );
  assert.equal(c.capturadas, 2);
  assert.equal(c.faltan, 0);
  assert.deepEqual(c.pendientes, []);
});

test('los pendientes salen por nombre: es la lista con la que se abre la captura', () => {
  const c = capturaDelCurso(
    CURSO,
    [alumno('a1', { nombre: 'Zoe' }), alumno('a2', { nombre: 'Ángel' }), alumno('a3', { nombre: 'Beto' })],
    [],
    'T1',
  );
  assert.deepEqual(c.pendientes.map((p) => p.alumno), ['Ángel', 'Beto', 'Zoe']);
});

/* ── La bandeja ──────────────────────────────────────────────────────────── */

test('bandeja: la cola de calificar solo trae tareas con entregas sin nota, lo vencido primero', async () => {
  const { colaPorCalificar } = await import('./mi-jornada');
  const base = { cursoId: 'c1', curso: 'Mate', grupo: '1o A', entregas: 10, alumnos: 20 };
  const cola = colaPorCalificar([
    { ...base, id: 'sin-fecha', titulo: 'Lectura', venceEn: null, porCalificar: 9 },
    { ...base, id: 'nada', titulo: 'Todo calificado', venceEn: '2026-11-10T00:00:00Z', porCalificar: 0 },
    { ...base, id: 'reciente', titulo: 'Restas', venceEn: '2026-11-20T00:00:00Z', porCalificar: 2 },
    { ...base, id: 'vieja', titulo: 'Sumas', venceEn: '2026-11-05T00:00:00Z', porCalificar: 1 },
  ]);
  assert.deepEqual(
    cola.map((t) => t.id),
    ['vieja', 'reciente', 'sin-fecha'],
  );
});

test('bandeja: alimenta «vence esta semana» con la regla de siempre', async () => {
  const { cursosDesdeBandeja, tareasQueVencen, enlaceATarea } = await import('./mi-jornada');
  const cursos = cursosDesdeBandeja([
    { id: 't1', titulo: 'Sumas', venceEn: '2026-11-24T23:59:00Z', cursoId: 'c1', curso: 'Mate', grupo: '1o A', entregas: 3, porCalificar: 1, alumnos: 20 },
    { id: 't2', titulo: 'Mapa', venceEn: '2027-01-10T23:59:00Z', cursoId: 'c2', curso: 'Geo', grupo: null, entregas: 0, porCalificar: 0, alumnos: 18 },
  ]);
  assert.equal(cursos.length, 2);
  const v = tareasQueVencen(cursos, '2026-11-22');
  assert.deepEqual(v.map((t) => t.id), ['t1']);
  assert.equal(v[0]!.entregas, 3);
  assert.equal(enlaceATarea({ cursoId: 'c 1', id: 't1' }), '/aula?curso=c%201&tarea=t1');
});
