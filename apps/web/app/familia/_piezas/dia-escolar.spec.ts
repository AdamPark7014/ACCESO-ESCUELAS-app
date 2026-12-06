/**
 * «¿Mi hijo llegó hoy?», comprobado.
 *
 * Aquí vivió el defecto más caro del portal: `retardo` pasó de booleano a la
 * unión `'puntual' | 'retardo' | 'sin-juzgar'` y quedaron tres comprobaciones
 * `retardo ? ámbar : verde` en el JSX. `'puntual'` es *truthy*, así que a
 * 1.868 de 2.440 entradas de preescolar el portal les puso retardo. El tipo
 * era correcto antes y después; ninguna versión de `tsc` iba a decir nada.
 *
 * De ahí el reparto de estas pruebas: la mitad fija **qué valor** sale para
 * cada veredicto del motor —que es lo que el JSX pinta— y la otra mitad se
 * ocupa de la frontera de la hora y de la zona horaria, que es la otra manera
 * que tiene esta pantalla de mentirle a una madre sobre su propio hijo.
 *
 * Los `as unknown as` viven solo en las dos fábricas: `MarcajeAsistencia`
 * arrastra el alumno, su persona y su grupo enteros, y `estadoDelDia` no mira
 * ninguno de los tres.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { ClasificacionPaso, JornadaEscolar, MarcajeAsistencia } from '@escuela/dominio';

import { estadoDelDia, marcajesPorAlumno, type Puntualidad } from './dia-escolar';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

type Sentido = 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO';

function paso(
  ocurrioEn: string,
  sentido: Sentido,
  clasificacion: ClasificacionPaso | null = null,
  alumnoId = 'alu-1',
): MarcajeAsistencia {
  return { id: `m-${ocurrioEn}-${sentido}`, alumnoId, ocurrioEn, sentido, clasificacion } as unknown as MarcajeAsistencia;
}

/** Preescolar de este plantel: entra de 8:15 a 8:45. */
function jornadaPreescolar(sobrescribir: Partial<JornadaEscolar> = {}): JornadaEscolar {
  return {
    nivel: 'PREESCOLAR',
    entradaDesde: '08:15',
    entradaHasta: '08:45',
    antiPassbackMin: 0,
    configurada: true,
    actualizadoEn: null,
    ...sobrescribir,
  };
}

/**
 * México va en UTC−6 todo el año desde 2022. Estas constantes se escriben en
 * UTC a propósito: si alguien las cambia a hora local, la prueba deja de medir
 * lo que dice medir.
 */
const MIERCOLES_0830_CDMX = new Date('2026-09-30T14:30:00Z');
const MIERCOLES_0845_CDMX = new Date('2026-09-30T14:45:00Z');
const MIERCOLES_0846_CDMX = new Date('2026-09-30T14:46:00Z');
const VIERNES_1830_CDMX = new Date('2026-10-03T00:30:00Z');
const SABADO_0900_CDMX = new Date('2026-10-03T15:00:00Z');

/* ══════════════════════════════════════════════════════════════════════════
   Los tres estados de la puntualidad

   Se parecen y no son lo mismo. Esa es toda la prueba.
   ══════════════════════════════════════════════════════════════════════════ */

test('un niño que llegó a tiempo no sale marcado con retardo en el portal de su madre', () => {
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', 'ENTRADA')], null);
  assert.equal(estado.tipo, 'dentro');
  assert.equal(estado.tipo === 'dentro' && estado.retardo, 'puntual');
});

test('un marcaje que nadie ha clasificado no cuenta como retardo', () => {
  // `clasificacion: null` es «este paso nunca pasó por el motor». En la base
  // sembrada hay marcajes así a propósito.
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', null)], null);
  assert.equal(estado.tipo === 'dentro' && estado.retardo, 'sin-juzgar');
});

test('un marcaje que nadie ha clasificado tampoco cuenta como puntual', () => {
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', null)], null);
  assert.notEqual(estado.tipo === 'dentro' && estado.retardo, 'puntual');
});

test('un paso que el motor vio y descartó no es una llegada puntual', () => {
  // `NINGUNA` es el lector diciendo que el intento no contó, o el
  // anti-passback comiéndose un segundo paso. No es prueba de que llegara bien,
  // ni siquiera de que llegara: desde 2026-12-06 no cuenta como llegada (igual
  // que `entradaDelDia` en el móvil y que la tabla de paridad).
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', 'NINGUNA')], null);
  assert.equal(estado.tipo, 'sin-paso');
});

test('llegar tarde se dice tarde', () => {
  const estado = estadoDelDia([paso('2026-09-30T15:20:00Z', 'ENTRADA', 'RETARDO')], null);
  assert.equal(estado.tipo === 'dentro' && estado.retardo, 'retardo');
});

test('los tres veredictos son truthy: quien los lea con «retardo ? ámbar : verde» pinta retardo a todo el plantel', () => {
  // Esta es la prueba del defecto que costó 1.868 entradas de preescolar mal
  // contadas. No comprueba `dia-escolar.ts` —ahí no estaba el fallo— sino la
  // propiedad del tipo que hace que el fallo sea invisible al compilador: los
  // tres valores son cadenas no vacías, así que NINGÚN `if (retardo)` distingue
  // «llegó bien» de «llegó tarde».
  //
  // Si alguna vez alguien vuelve a meter un booleano aquí, o un valor vacío,
  // esta prueba se cae y con ella la falsa sensación de seguridad.
  const veredictos: Puntualidad[] = ['puntual', 'retardo', 'sin-juzgar'];
  for (const v of veredictos) {
    assert.equal(typeof v, 'string');
    assert.ok(Boolean(v), `«${v}» es truthy: comprobarlo con un if no dice nada`);
  }
  assert.equal(new Set(veredictos).size, 3, 'los tres estados tienen que ser distinguibles');
});

/* ══════════════════════════════════════════════════════════════════════════
   Qué paso es cuál
   ══════════════════════════════════════════════════════════════════════════ */

test('la hora de llegada es la del primer paso, aunque el niño vuelva a pasar el rostro a las diez', () => {
  const estado = estadoDelDia(
    [
      paso('2026-09-30T16:00:00Z', 'ENTRADA', 'RETARDO'),
      paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    ],
    null,
  );
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '7:45 a.m.');
  assert.equal(estado.tipo === 'dentro' && estado.retardo, 'puntual');
});

test('si salió al recreo y volvió, la salida que cuenta es la última', () => {
  const estado = estadoDelDia(
    [
      paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
      paso('2026-09-30T17:00:00Z', 'SALIDA'),
      paso('2026-09-30T20:00:00Z', 'SALIDA'),
    ],
    null,
  );
  assert.equal(estado.tipo, 'salio');
  assert.equal(estado.tipo === 'salio' && estado.salida, '2:00 p.m.');
});

test('el orden en que llegan los marcajes de la API no cambia lo que ve el padre', () => {
  const desordenados = [
    paso('2026-09-30T20:00:00Z', 'SALIDA'),
    paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    paso('2026-09-30T17:00:00Z', 'SALIDA'),
  ];
  const ordenados = [...desordenados].sort((a, b) => a.ocurrioEn.localeCompare(b.ocurrioEn));
  assert.deepEqual(estadoDelDia(desordenados, null), estadoDelDia(ordenados, null));
});

test('entró y no consta salida: el portal no afirma que siga en la escuela', () => {
  // A las 10 de la mañana nadie ha salido todavía. «Sigue en la escuela» es una
  // afirmación que no tenemos cómo respaldar; «entró y no consta su salida» sí.
  const estado = estadoDelDia([paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')], null);
  assert.equal(estado.tipo, 'dentro');
});

test('solo consta la salida: no se le inventa una puntualidad al niño', () => {
  // Pasa cuando el torniquete de entrada falla y el de salida no.
  const estado = estadoDelDia([paso('2026-09-30T20:00:00Z', 'SALIDA')], null);
  assert.equal(estado.tipo, 'salio');
  assert.equal(estado.tipo === 'salio' && estado.entrada, null);
  assert.equal(estado.tipo === 'salio' && estado.retardo, 'sin-juzgar');
});

test('un paso que la puerta no supo hacia dónde iba se dice tal cual', () => {
  const estado = estadoDelDia([paso('2026-09-30T13:45:00Z', 'DESCONOCIDO')], null);
  assert.equal(estado.tipo, 'paso-sin-sentido');
  assert.equal(estado.tipo === 'paso-sin-sentido' && estado.cuando, '7:45 a.m.');
});

test('un paso sin sentido no tapa la entrada de verdad que sí hubo', () => {
  const estado = estadoDelDia(
    [paso('2026-09-30T13:40:00Z', 'DESCONOCIDO'), paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')],
    null,
  );
  assert.equal(estado.tipo, 'dentro');
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '7:45 a.m.');
});

test('la hora se escribe en la del colegio, no en la del portátil que mira', () => {
  // 13:45Z son las 7:45 de la mañana en México. Si esto empieza a decir «1:45
  // p.m.» es que alguien quitó la zona del plantel de `lib/reloj`.
  const estado = estadoDelDia([paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')], null);
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '7:45 a.m.');
});

/* ══════════════════════════════════════════════════════════════════════════
   El que no ha cruzado
   ══════════════════════════════════════════════════════════════════════════ */

test('sin jornada, el portal se calla en vez de suponer una hora de cierre', () => {
  const estado = estadoDelDia([], null, MIERCOLES_0846_CDMX);
  assert.equal(estado.tipo, 'sin-paso');
  assert.equal(estado.tipo === 'sin-paso' && estado.horario, null);
});

test('con la hora de la jornada corrupta tampoco se supone una de reserva', () => {
  // Un valor de reserva único acierta en un nivel y miente en los otros tres.
  const estado = estadoDelDia([], jornadaPreescolar({ entradaHasta: '99:99' }), MIERCOLES_0846_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario, null);
});

test('a las 8:30 en preescolar, no haber cruzado todavía no es para preocuparse', () => {
  // Su entrada cierra a las 8:45. A las 8:30 medio salón va de camino.
  const estado = estadoDelDia([], jornadaPreescolar(), MIERCOLES_0830_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, false);
});

test('justo a la hora de cierre todavía no se le da por ausente', () => {
  // La frontera exacta: a las 8:45 en punto la entrada aún no se pasó.
  const estado = estadoDelDia([], jornadaPreescolar(), MIERCOLES_0845_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, false);
});

test('un minuto después del cierre sí se le espera y no ha llegado', () => {
  const estado = estadoDelDia([], jornadaPreescolar(), MIERCOLES_0846_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, true);
});

test('la hora de cierre se le escribe a la madre en el habla del colegio', () => {
  const estado = estadoDelDia([], jornadaPreescolar(), MIERCOLES_0830_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.limite, '8:45 a.m.');
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.ventana, '8:15 a.m. a 8:45 a.m.');
});

test('sábado sin pasos: no es que no llegara, es que el plantel no abre', () => {
  const estado = estadoDelDia([], jornadaPreescolar(), SABADO_0900_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.finDeSemana, true);
});

test('un viernes a las seis y media de la tarde no es fin de semana, aunque en UTC ya sea sábado', () => {
  // El fallo de las seis de la tarde, en su versión de portal: con
  // `getDay()` sobre UTC, el viernes por la noche el papá leería «el plantel
  // no abre hoy» cuando su hijo estuvo en clase esa mañana.
  const estado = estadoDelDia([], jornadaPreescolar(), VIERNES_1830_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.finDeSemana, false);
});

test('el sábado por la mañana no se le espera, y el horario no dice lo contrario', () => {
  // Esta prueba fijaba `esperado: true` como defecto latente: la comparación
  // era solo `minutosAhora > limiteMin` y no miraba el día. No se veía porque
  // `tarjeta-hijo.tsx` comprueba `!estado.finDeSemana` antes de leer el
  // horario, pero la trampa estaba puesta para la siguiente pantalla que
  // leyera `horario.esperado` a secas: «ya cerró la entrada y no ha cruzado»
  // un sábado a las nueve.
  //
  // La expectativa cambió porque un campo que solo es correcto si quien lo lee
  // recuerda mirar otro campo del mismo objeto no es correcto. `finDeSemana`
  // sigue publicándose para poder escribir «el plantel no abre hoy»; lo que ya
  // no hace falta es consultarlo para no equivocarse con `esperado`.
  const estado = estadoDelDia([], jornadaPreescolar(), SABADO_0900_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.finDeSemana, true);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, false);
  assert.equal(
    estado.tipo === 'sin-paso' && estado.horario?.limite,
    '8:45 a.m.',
    'la hora de su nivel se sigue pudiendo enseñar: el sábado no la borra',
  );
});

test('entre semana, pasada la hora de cierre, sí se le espera', () => {
  // El contrapeso del caso de arriba, para que «no mires solo el día» no se
  // convierta en «no avises nunca».
  const estado = estadoDelDia([], jornadaPreescolar(), VIERNES_1830_CDMX);
  assert.equal(estado.tipo === 'sin-paso' && estado.finDeSemana, false);
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, true);
});

/* ══════════════════════════════════════════════════════════════════════════
   Agrupar los marcajes de varios hermanos
   ══════════════════════════════════════════════════════════════════════════ */

test('un día sin un solo paso en todo el plantel da un mapa vacío, no un mapa de listas vacías', () => {
  assert.equal(marcajesPorAlumno([]).size, 0);
});

test('los pasos de dos hermanos no se mezclan en la misma tarjeta', () => {
  const mapa = marcajesPorAlumno([
    paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA', 'hija'),
    paso('2026-09-30T13:50:00Z', 'ENTRADA', 'RETARDO', 'hijo'),
    paso('2026-09-30T20:00:00Z', 'SALIDA', null, 'hija'),
  ]);
  assert.equal(mapa.size, 2);
  assert.equal(mapa.get('hija')!.length, 2);
  assert.equal(mapa.get('hijo')!.length, 1);
});

test('un hijo que hoy no pasó por la puerta no aparece en el mapa: la falta es la ausencia de dato', () => {
  const mapa = marcajesPorAlumno([paso('2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA', 'hija')]);
  assert.equal(mapa.has('hijo'), false);
  // Y por eso la tarjeta de ese hijo se construye con la lista vacía, que es
  // lo que produce el estado «sin-paso» y no un error.
  assert.equal(estadoDelDia(mapa.get('hijo') ?? [], null).tipo, 'sin-paso');
});

/* ══════════════════════════════════════════════════════════════════════════
   Origen, pasos descartados y zona del plantel (2026-12-06)

   Las tres cosas que la web contestaba distinto que el móvil
   (`DiaDelHijo.kt`) y que estaban anotadas como deuda de paridad.
   ══════════════════════════════════════════════════════════════════════════ */

function manual(ocurrioEn: string, clasificacion: ClasificacionPaso | null = null): MarcajeAsistencia {
  return { ...paso(ocurrioEn, 'ENTRADA', clasificacion), origen: 'MANUAL' } as MarcajeAsistencia;
}

test('una llegada tecleada por un maestro cuenta como llegada, sin hora y sin juzgar', () => {
  const estado = estadoDelDia([manual('2026-09-30T14:20:00Z', 'ENTRADA')], null);
  assert.equal(estado.tipo, 'dentro');
  if (estado.tipo !== 'dentro') return;
  assert.equal(estado.entrada, null);
  assert.equal(estado.entradaAMano, true);
  assert.equal(estado.retardo, 'sin-juzgar');
});

test('una llegada a mano y luego la salida no dice «no quedó registro de su entrada»', () => {
  const estado = estadoDelDia(
    [manual('2026-09-30T14:20:00Z', 'RETARDO'), paso('2026-09-30T20:00:00Z', 'SALIDA')],
    null,
  );
  assert.equal(estado.tipo, 'salio');
  if (estado.tipo !== 'salio') return;
  assert.equal(estado.entrada, null);
  assert.equal(estado.entradaAMano, true);
  assert.equal(estado.retardo, 'sin-juzgar');
});

test('sin `origen` el marcaje es del torniquete, como en las respuestas viejas', () => {
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', 'ENTRADA')], null);
  assert.equal(estado.tipo === 'dentro' && estado.entradaAMano, false);
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '8:20 a.m.');
});

test('un paso que el motor descartó (NINGUNA) no es una llegada', () => {
  const estado = estadoDelDia(
    [paso('2026-09-30T14:20:00Z', 'ENTRADA', 'NINGUNA')],
    jornadaPreescolar(),
    MIERCOLES_0830_CDMX,
  );
  assert.equal(estado.tipo, 'sin-paso');
  assert.equal(estado.tipo === 'sin-paso' && estado.horario?.esperado, false);
});

test('tras un paso descartado, la llegada buena es la que cuenta', () => {
  const estado = estadoDelDia(
    [paso('2026-09-30T14:20:00Z', 'ENTRADA', 'NINGUNA'), paso('2026-09-30T14:25:00Z', 'ENTRADA', 'ENTRADA')],
    null,
  );
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '8:25 a.m.');
});

test('el día y la hora son los del plantel: en Tijuana el viernes a las 11 p.m. no es sábado', () => {
  // 2026-09-12T06:30Z: sábado 0:30 en CDMX, viernes 23:30 en Tijuana (UTC−7).
  const ahora = new Date('2026-09-12T06:30:00Z');
  const enCdmx = estadoDelDia([], jornadaPreescolar(), ahora);
  const enTijuana = estadoDelDia([], jornadaPreescolar(), ahora, 'America/Tijuana');
  assert.equal(enCdmx.tipo === 'sin-paso' && enCdmx.finDeSemana, true);
  assert.equal(enTijuana.tipo === 'sin-paso' && enTijuana.finDeSemana, false);
  assert.equal(enTijuana.tipo === 'sin-paso' && enTijuana.horario?.esperado, true);
});

test('la hora de entrada se escribe en la zona del plantel', () => {
  const estado = estadoDelDia(
    [paso('2026-09-30T14:20:00Z', 'ENTRADA', 'ENTRADA')],
    null,
    MIERCOLES_0830_CDMX,
    'America/Tijuana',
  );
  assert.equal(estado.tipo === 'dentro' && estado.entrada, '7:20 a.m.');
});

test('una salida tecleada a mano no enseña la hora del tecleo', () => {
  const salidaAMano = { ...paso('2026-10-01T00:05:00Z', 'SALIDA'), origen: 'MANUAL' } as MarcajeAsistencia;
  const estado = estadoDelDia([paso('2026-09-30T14:20:00Z', 'ENTRADA', 'ENTRADA'), salidaAMano], null);
  assert.equal(estado.tipo, 'salio');
  assert.equal(estado.tipo === 'salio' && estado.salida, null);
  assert.equal(estado.tipo === 'salio' && estado.entrada, '8:20 a.m.');
});

test('un paso sin sentido que no vino del torniquete no enseña hora', () => {
  const raro = { ...paso('2026-09-30T14:20:00Z', 'DESCONOCIDO'), origen: 'IMPORTADO' } as MarcajeAsistencia;
  const estado = estadoDelDia([raro], null);
  assert.equal(estado.tipo === 'paso-sin-sentido' && estado.cuando, null);
});
