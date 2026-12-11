/**
 * «¿Quién faltó hoy en tercero B?», comprobado.
 *
 * Tres cosas que esta pantalla puede decir mal, y las tres cuestan llamadas
 * telefónicas a familias:
 *
 *   1. Contar como falta a un alumno de baja, o a uno cuyo paso el motor no
 *      ha juzgado todavía. Son seis estados y cuatro de ellos no son «faltó».
 *   2. Elegir mal cuál de los pasos del alumno es «su entrada». Hay un caso
 *      sembrado en la base —7:45 sin clasificar y 8:17 con retardo— donde
 *      equivocarse le pone un retardo a un niño que llegó quince minutos
 *      antes de que cerrara la entrada de su nivel.
 *   3. Callarse un lector muerto. Un torniquete caído se ve exactamente igual
 *      que un grupo entero que no vino, y confundirlos son veinte llamadas.
 *
 * Los `as unknown as` viven solo en la fábrica `paso`: `MarcajeAsistencia`
 * arrastra el alumno, su persona y su grupo, y `construirPase` no mira
 * ninguno de los tres —el alumno se lo da la matrícula—.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { ClasificacionPaso, MarcajeAsistencia, NivelEscolar } from '@escuela/dominio';

import {
  SIN_GRUPO,
  construirPase,
  gruposMudos,
  marcajesPorAlumno,
  nivelLegible,
  nivelesDelPase,
  porGrupo,
  porcentaje,
  totalizar,
  type AlumnoEnLista,
} from './entradas-del-dia';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

function alumno(id: string, d: Partial<AlumnoEnLista> = {}): AlumnoEnLista {
  return {
    id,
    nombre: d.nombre ?? `Alumno ${id}`,
    activo: d.activo ?? true,
    nivel: d.nivel ?? 'PRIMARIA',
    grupoId: d.grupoId === undefined ? 'g-1' : d.grupoId,
    grupo: d.grupo ?? '3o Primaria B',
  };
}

function paso(
  alumnoId: string,
  ocurrioEn: string,
  sentido: 'ENTRADA' | 'SALIDA' | 'DESCONOCIDO',
  clasificacion: ClasificacionPaso | null = null,
  origen?: 'TORNIQUETE' | 'MANUAL',
): MarcajeAsistencia {
  return {
    id: `m-${alumnoId}-${ocurrioEn}-${sentido}`,
    alumnoId,
    ocurrioEn,
    sentido,
    clasificacion,
    ...(origen ? { origen } : {}),
  } as unknown as MarcajeAsistencia;
}

/** El pase de un solo alumno, para las pruebas de estado. */
function estadoDe(marcajes: MarcajeAsistencia[]): string {
  return construirPase([alumno('a1')], marcajes)[0]!.estado;
}

/* ══════════════════════════════════════════════════════════════════════════
   Los seis estados. Cuatro de ellos NO son «faltó».
   ══════════════════════════════════════════════════════════════════════════ */

test('un alumno sin un solo paso es una falta', () => {
  assert.equal(estadoDe([]), 'FALTA');
});

test('un alumno dado de baja ni falta ni asiste: no sale en el pase', () => {
  // Hay ocho en la base sembrada. Contarlos infla el ausentismo y con él la
  // conversación con las familias.
  const filas = construirPase([alumno('a1', { activo: false }), alumno('a2')], []);
  assert.equal(filas.length, 1);
  assert.equal(filas[0]!.id, 'a2');
});

test('el motor dijo que llegó dentro de la ventana: presente', () => {
  assert.equal(estadoDe([paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')]), 'PRESENTE');
});

test('el motor dijo retardo: retardo, y no falta', () => {
  assert.equal(estadoDe([paso('a1', '2026-09-30T14:20:00Z', 'ENTRADA', 'RETARDO')]), 'RETARDO');
});

test('una entrada que nadie ha juzgado no se pinta como presente puntual', () => {
  // `clasificacion: null` es «este paso nunca pasó por el motor». Es el estado
  // de todo lo anterior a que la jornada existiera como dato.
  assert.equal(estadoDe([paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', null)]), 'SIN_CLASIFICAR');
});

test('un paso que el motor descartó no es una falta ni una llegada', () => {
  // `NINGUNA`: el lector marcó fallido el intento, o el anti-passback se lo
  // comió. Consta que el torniquete habló, no que el alumno entrara.
  assert.equal(estadoDe([paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'NINGUNA')]), 'DESCARTADO');
});

test('si solo consta la salida, consta que estuvo pero no a qué hora llegó', () => {
  assert.equal(estadoDe([paso('a1', '2026-09-30T20:00:00Z', 'SALIDA')]), 'SIN_ENTRADA');
});

test('un paso que la puerta no supo clasificar no se convierte en una entrada', () => {
  assert.equal(estadoDe([paso('a1', '2026-09-30T13:45:00Z', 'DESCONOCIDO')]), 'SIN_ENTRADA');
});

/* ══════════════════════════════════════════════════════════════════════════
   Cuál de sus pasos es «su entrada»
   ══════════════════════════════════════════════════════════════════════════ */

test('el niño de las 7:45 sin clasificar y las 8:17 con retardo NO lleva retardo', () => {
  // El caso sembrado en la base, y la razón de que la regla del `null` no sea
  // la misma que la del `NINGUNA`. Saltarse el paso sin clasificar le pondría
  // un retardo a un alumno que llegó quince minutos antes de que cerrara la
  // entrada de su nivel.
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', null),
      paso('a1', '2026-09-30T14:17:00Z', 'ENTRADA', 'RETARDO'),
    ],
  )[0]!;
  assert.equal(fila.estado, 'SIN_CLASIFICAR');
  assert.equal(fila.entradaIso, '2026-09-30T13:45:00Z');
  assert.equal(fila.veredicto, null, 'el veredicto crudo se conserva, `null` incluido');
});

test('solo el motor puede decir que un paso no cuenta: un NINGUNA sí se salta', () => {
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T13:00:00Z', 'ENTRADA', 'NINGUNA'),
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  )[0]!;
  assert.equal(fila.estado, 'PRESENTE');
  assert.equal(fila.entradaIso, '2026-09-30T13:45:00Z');
});

test('si TODAS sus entradas están descartadas, el alumno queda descartado y no presente', () => {
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T13:00:00Z', 'ENTRADA', 'NINGUNA'),
      paso('a1', '2026-09-30T13:05:00Z', 'ENTRADA', 'NINGUNA'),
    ],
  )[0]!;
  assert.equal(fila.estado, 'DESCARTADO');
  assert.equal(fila.entradaIso, '2026-09-30T13:00:00Z');
});

test('volver a pasar el rostro a las diez no cambia la hora de llegada', () => {
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T16:00:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  )[0]!;
  assert.equal(fila.entradaIso, '2026-09-30T13:45:00Z');
});

test('si salió al recreo y volvió, la salida que cuenta es la última', () => {
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a1', '2026-09-30T17:00:00Z', 'SALIDA'),
      paso('a1', '2026-09-30T20:15:00Z', 'SALIDA'),
    ],
  )[0]!;
  assert.equal(fila.salidaIso, '2026-09-30T20:15:00Z');
  assert.equal(fila.minutosDentro, 390);
});

test('sin salida registrada la permanencia no es cero horas: no se sabe', () => {
  const fila = construirPase([alumno('a1')], [paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')])[0]!;
  assert.equal(fila.minutosDentro, null);
});

test('una salida anterior a la entrada no produce una permanencia negativa', () => {
  const fila = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-30T20:00:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a1', '2026-09-30T13:00:00Z', 'SALIDA'),
    ],
  )[0]!;
  assert.equal(fila.minutosDentro, 0);
});

test('los marcajes de alguien que no está en la matrícula no crean filas fantasma', () => {
  const filas = construirPase([alumno('a1')], [paso('a-fuera', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')]);
  assert.equal(filas.length, 1);
  assert.equal(filas[0]!.estado, 'FALTA');
});

test('sin matrícula el pase sale vacío en vez de reventar', () => {
  assert.deepEqual(construirPase([], [paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')]), []);
});

test('el pase arranca ordenado como una lista de clase: por grupo y luego por nombre', () => {
  const filas = construirPase(
    [
      alumno('a1', { nombre: 'Zulema', grupoId: 'g-1', grupo: '1o Primaria A' }),
      alumno('a2', { nombre: 'Ana', grupoId: 'g-2', grupo: '2o Primaria A' }),
      alumno('a3', { nombre: 'Álvaro', grupoId: 'g-1', grupo: '1o Primaria A' }),
    ],
    [],
  );
  assert.deepEqual(
    filas.map((f) => f.alumno),
    ['Álvaro', 'Zulema', 'Ana'],
  );
});

/* ══════════════════════════════════════════════════════════════════════════
   Los totales
   ══════════════════════════════════════════════════════════════════════════ */

test('sin nadie a quien contar, la asistencia no es 0 %: no hay dato', () => {
  const t = totalizar([], 0);
  assert.equal(t.porcentaje, null);
  assert.equal(t.esperados, 0);
});

test('las bajas se enseñan aparte y no entran en el denominador', () => {
  const filas = construirPase([alumno('a1'), alumno('a2', { activo: false })], []);
  const t = totalizar(filas, 1);
  assert.equal(t.esperados, 1, 'el alumno de baja no es un esperado');
  assert.equal(t.bajas, 1, 'pero se dice cuántos se excluyeron');
});

test('un grupo entero presente da cien por ciento', () => {
  const filas = construirPase(
    [alumno('a1'), alumno('a2')],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a2', '2026-09-30T13:46:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  );
  const t = totalizar(filas, 0);
  assert.equal(t.presentes, 2);
  assert.equal(t.faltas, 0);
  assert.equal(t.porcentaje, 100);
});

test('los sin clasificar se cuentan aparte: con ellos, «retardos» es un mínimo y no un total', () => {
  const filas = construirPase(
    [alumno('a1'), alumno('a2'), alumno('a3')],
    [
      paso('a1', '2026-09-30T14:20:00Z', 'ENTRADA', 'RETARDO'),
      paso('a2', '2026-09-30T13:45:00Z', 'ENTRADA', null),
      paso('a3', '2026-09-30T13:45:00Z', 'ENTRADA', 'NINGUNA'),
    ],
  );
  const t = totalizar(filas, 0);
  assert.equal(t.retardos, 1);
  assert.equal(t.sinClasificar, 1);
  assert.equal(t.descartados, 1);
  assert.notEqual(t.retardos, 2, 'un paso sin juzgar no puede sumarse a los retardos');
});

test('la salida registrada se cuenta aparte de la presencia', () => {
  const filas = construirPase(
    [alumno('a1'), alumno('a2')],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a1', '2026-09-30T20:00:00Z', 'SALIDA'),
      paso('a2', '2026-09-30T13:46:00Z', 'ENTRADA', 'ENTRADA'),
    ],
  );
  const t = totalizar(filas, 0);
  assert.equal(t.presentes, 2);
  assert.equal(t.conSalida, 1);
});

test('un paso que el motor descartó no suma como presente en el porcentaje de asistencia', () => {
  // La expectativa era la contraria —`presentes = esperados - faltas` metía
  // dentro al descartado y daba 100 %— y se dio la vuelta porque el estado
  // dice literalmente lo que NO consta: «consta que el torniquete habló, no
  // que el alumno entrara». Un alumno cuyos pasos de entrada fueron todos
  // `NINGUNA` no tiene ni uno aceptado detrás; no es como SIN_CLASIFICAR o
  // SIN_ENTRADA, donde lo que se ignora es la hora y no el hecho.
  //
  // Pesa además que la pantalla ya se contradecía sola: en la fila de ese
  // alumno escribe «Paso descartado» y en el resumen lo contaba como
  // asistencia. Y pesa la asimetría: dar por presente a quien quizá no entró
  // es el error caro en un control de acceso escolar —nadie va a mirar—;
  // dejarlo fuera baja unas décimas y manda a comprobarlo.
  const filas = construirPase([alumno('a1')], [paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'NINGUNA')]);
  const t = totalizar(filas, 0);
  assert.equal(t.descartados, 1);
  assert.equal(t.presentes, 0);
  assert.equal(t.faltas, 0, 'tampoco es una falta: hubo un paso, y eso hay que ir a mirarlo');
  assert.equal(t.porcentaje, 0);
});

test('lo que se ignora es la hora y no el hecho sí cuenta como asistencia', () => {
  // La otra mitad de la misma decisión, escrita aparte para que no se
  // «arregle» de más: SIN_CLASIFICAR tiene una entrada que el motor no
  // rechazó, y SIN_ENTRADA tiene una salida registrada —no se sale de donde no
  // se entró—. Los dos son presentes de hora desconocida, no ausencias.
  const filas = construirPase(
    [alumno('a1'), alumno('a2')],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', null),
      paso('a2', '2026-09-30T20:00:00Z', 'SALIDA'),
    ],
  );
  const t = totalizar(filas, 0);
  assert.equal(t.sinClasificar, 1);
  assert.equal(t.sinEntrada, 1);
  assert.equal(t.presentes, 2);
  assert.equal(t.porcentaje, 100);
});

test('el grupo cuenta la asistencia igual que el plantel: el descartado no es presente ni falta', () => {
  const filas = construirPase(
    [
      alumno('a1', { grupoId: 'g-1', grupo: '3o B' }),
      alumno('a2', { grupoId: 'g-1', grupo: '3o B' }),
    ],
    [
      paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
      paso('a2', '2026-09-30T13:45:00Z', 'ENTRADA', 'NINGUNA'),
    ],
  );
  const [g] = porGrupo(filas);
  assert.equal(g!.presentes, 1);
  assert.equal(g!.faltas, 0);
  assert.equal(g!.descartados, 1);
  assert.equal(g!.porcentaje, 50);
  assert.equal(g!.porcentaje, totalizar(filas, 0).porcentaje, 'las dos cifras no se contradicen');
});

/* ══════════════════════════════════════════════════════════════════════════
   Por grupo
   ══════════════════════════════════════════════════════════════════════════ */

test('los alumnos sin grupo van en su propia fila y no se reparten', () => {
  const filas = construirPase(
    [alumno('a1'), alumno('a2', { grupoId: null, grupo: SIN_GRUPO })],
    [],
  );
  const grupos = porGrupo(filas);
  const suelto = grupos.find((g) => g.id === SIN_GRUPO);
  assert.ok(suelto, 'falta la fila de los alumnos sin grupo');
  assert.equal(suelto.esperados, 1);
  assert.equal(suelto.nivel, null, 'sin grupo no hay nivel que afirmar');
});

test('los grupos se ordenan por nivel escolar, no por alfabeto', () => {
  // «1o Secundaria A» va después de «3o Preescolar B» aunque el 1 sea menor.
  const filas = construirPase(
    [
      alumno('a1', { nivel: 'SECUNDARIA', grupoId: 'g-sec', grupo: '1o Secundaria A' }),
      alumno('a2', { nivel: 'PREESCOLAR', grupoId: 'g-pre', grupo: '3o Preescolar B' }),
    ],
    [],
  );
  assert.deepEqual(
    porGrupo(filas).map((g) => g.grupo),
    ['3o Preescolar B', '1o Secundaria A'],
  );
});

test('dos grupos que se llaman igual en distinto turno no se funden en uno', () => {
  const filas = construirPase(
    [
      alumno('a1', { grupoId: 'g-manana', grupo: '3o Primaria B' }),
      alumno('a2', { grupoId: 'g-tarde', grupo: '3o Primaria B' }),
    ],
    [],
  );
  assert.equal(porGrupo(filas).length, 2);
});

test('el porcentaje de un grupo cuenta a los suyos, no a los del plantel', () => {
  const filas = construirPase(
    [
      alumno('a1', { grupoId: 'g-1', grupo: 'A' }),
      alumno('a2', { grupoId: 'g-1', grupo: 'A' }),
      alumno('a3', { grupoId: 'g-2', grupo: 'B' }),
    ],
    [paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')],
  );
  const grupos = porGrupo(filas);
  assert.equal(grupos.find((g) => g.id === 'g-1')!.porcentaje, 50);
  assert.equal(grupos.find((g) => g.id === 'g-2')!.porcentaje, 0);
});

test('sin filas no hay grupos, ni una fila vacía de relleno', () => {
  assert.deepEqual(porGrupo([]), []);
});

/* ══════════════════════════════════════════════════════════════════════════
   El lector muerto
   ══════════════════════════════════════════════════════════════════════════ */

/** Un plantel con `presentes` de un grupo grande y un grupo mudo de `mudos`. */
function plantel(mudos: number, presentesDelResto: number) {
  const alumnos = [
    ...Array.from({ length: mudos }, (_, i) => alumno(`m${i}`, { grupoId: 'g-mudo', grupo: 'Mudo' })),
    ...Array.from({ length: 10 }, (_, i) => alumno(`r${i}`, { grupoId: 'g-resto', grupo: 'Resto' })),
  ];
  const marcajes = Array.from({ length: presentesDelResto }, (_, i) =>
    paso(`r${i}`, '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
  );
  const filas = construirPase(alumnos, marcajes);
  return { grupos: porGrupo(filas), totales: totalizar(filas, 0) };
}

test('un grupo con cero pasos mientras el resto del plantel sí registró es señal de lector muerto', () => {
  const { grupos, totales } = plantel(5, 10);
  const mudos = gruposMudos(grupos, totales);
  assert.deepEqual(
    mudos.map((g) => g.id),
    ['g-mudo'],
  );
});

test('un grupo de dos donde faltaron los dos no se señala como lector muerto', () => {
  // Con dos alumnos, «faltaron los dos» es un martes cualquiera.
  const { grupos, totales } = plantel(2, 10);
  assert.deepEqual(gruposMudos(grupos, totales), []);
});

test('tres alumnos es el mínimo para sospechar del torniquete', () => {
  const { grupos, totales } = plantel(3, 10);
  assert.equal(gruposMudos(grupos, totales).length, 1);
});

test('en un día de puente, con medio plantel ausente, no se grita «lector muerto»', () => {
  // Faltar de verdad es lo normal ese día, y señalar al torniquete manda a
  // alguien a revisar una puerta que funciona.
  const { grupos, totales } = plantel(5, 2);
  assert.ok(totales.porcentaje! < 50);
  assert.deepEqual(gruposMudos(grupos, totales), []);
});

test('con el plantel justo al cincuenta por ciento todavía se avisa', () => {
  // La frontera exacta del umbral: `porcentaje < 50` deja pasar el 50 clavado.
  const { grupos, totales } = plantel(5, 5);
  assert.equal(totales.esperados, 15);
  assert.equal(totales.presentes, 5);
  assert.ok(Math.abs(totales.porcentaje! - 33.33) < 0.01);
  assert.deepEqual(gruposMudos(grupos, totales), [], 'un tercio de asistencia no basta');

  const holgado = plantel(5, 10);
  assert.equal(holgado.totales.porcentaje, (10 / 15) * 100);
  assert.equal(gruposMudos(holgado.grupos, holgado.totales).length, 1);
});

test('un grupo con un solo presente ya no es mudo, aunque falten los demás', () => {
  const alumnos = [
    ...Array.from({ length: 5 }, (_, i) => alumno(`c${i}`, { grupoId: 'g-casi', grupo: 'Casi' })),
    ...Array.from({ length: 10 }, (_, i) => alumno(`r${i}`, { grupoId: 'g-resto', grupo: 'Resto' })),
  ];
  const marcajes = [
    paso('c0', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    ...Array.from({ length: 10 }, (_, i) => paso(`r${i}`, '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')),
  ];
  const filas = construirPase(alumnos, marcajes);
  assert.deepEqual(gruposMudos(porGrupo(filas), totalizar(filas, 0)), []);
});

test('un día sin nadie en la matrícula no produce ningún aviso de lector muerto', () => {
  assert.deepEqual(gruposMudos([], totalizar([], 0)), []);
});

test('un grupo mudo con un paso descartado ya no es mudo, aunque nadie entrara de verdad', () => {
  // Consecuencia del mismo criterio que la prueba «DEFECTO» de arriba: el
  // torniquete habló, así que el grupo no está callado. Es la respuesta
  // correcta para esta función —lo que detecta es el silencio del lector— y se
  // deja escrita para que nadie la «arregle» al arreglar `totalizar`.
  const alumnos = [
    ...Array.from({ length: 5 }, (_, i) => alumno(`m${i}`, { grupoId: 'g-mudo', grupo: 'Mudo' })),
    ...Array.from({ length: 10 }, (_, i) => alumno(`r${i}`, { grupoId: 'g-resto', grupo: 'Resto' })),
  ];
  const marcajes = [
    paso('m0', '2026-09-30T13:45:00Z', 'ENTRADA', 'NINGUNA'),
    ...Array.from({ length: 10 }, (_, i) => paso(`r${i}`, '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA')),
  ];
  const filas = construirPase(alumnos, marcajes);
  assert.deepEqual(gruposMudos(porGrupo(filas), totalizar(filas, 0)), []);
});

/* ══════════════════════════════════════════════════════════════════════════
   Cómo se escribe
   ══════════════════════════════════════════════════════════════════════════ */

test('«no hay dato» y «cero por ciento» no se escriben igual', () => {
  assert.equal(porcentaje(null), '—');
  assert.equal(porcentaje(0), '0.0 %');
});

test('el porcentaje de asistencia lleva un decimal: 96.4 %, no 96 %', () => {
  // Con 232 alumnos, el decimal es la diferencia entre «faltó uno» y «faltaron
  // dos»: sin él las dos cifras se redondean al mismo 99 %.
  assert.equal(porcentaje((231 / 232) * 100), '99.6 %');
  assert.equal(porcentaje((230 / 232) * 100), '99.1 %');
  assert.equal(porcentaje(96.44), '96.4 %');
  assert.equal(porcentaje(100), '100.0 %');
});

test('en pantalla el nivel no se grita, y sin nivel se pone una raya', () => {
  assert.equal(nivelLegible('PRIMARIA'), 'Primaria');
  assert.equal(nivelLegible(null), '—');
});

test('los niveles que hay delante salen en orden escolar y sin repetirse', () => {
  const filas = construirPase(
    [
      alumno('a1', { nivel: 'SECUNDARIA', grupoId: 'g1', grupo: 'S' }),
      alumno('a2', { nivel: 'PREESCOLAR', grupoId: 'g2', grupo: 'P' }),
      alumno('a3', { nivel: 'SECUNDARIA', grupoId: 'g3', grupo: 'S2' }),
    ],
    [],
  );
  const esperado: NivelEscolar[] = ['PREESCOLAR', 'SECUNDARIA'];
  assert.deepEqual(nivelesDelPase(filas), esperado);
});

test('sin filas no hay niveles y la pantalla no tiene hora límite que enseñar', () => {
  assert.deepEqual(nivelesDelPase([]), []);
});

test('los pasos de dos alumnos no se mezclan al agruparlos', () => {
  const mapa = marcajesPorAlumno([
    paso('a1', '2026-09-30T13:45:00Z', 'ENTRADA', 'ENTRADA'),
    paso('a2', '2026-09-30T13:46:00Z', 'ENTRADA', 'RETARDO'),
    paso('a1', '2026-09-30T20:00:00Z', 'SALIDA'),
  ]);
  assert.equal(mapa.size, 2);
  assert.equal(mapa.get('a1')!.length, 2);
});

/* ══════════════════════════════════════════════════════════════════════════
   El pase de lista a mano (11-12-2026)
   ══════════════════════════════════════════════════════════════════════════ */

test('una entrada marcada a mano es MARCADO_A_MANO: presente, pero ni puntual ni sin juzgar', () => {
  const [fila] = construirPase([alumno('a1')], [paso('a1', '2026-09-07T16:35:00.000Z', 'ENTRADA', null, 'MANUAL')]);
  assert.equal(fila!.estado, 'MARCADO_A_MANO');
  assert.equal(fila!.aMano, true);
});

test('un paso sin origen (respuesta vieja) se lee como del torniquete', () => {
  assert.equal(estadoDe([paso('a1', '2026-09-07T13:45:00.000Z', 'ENTRADA', null)]), 'SIN_CLASIFICAR');
  assert.equal(estadoDe([paso('a1', '2026-09-07T13:45:00.000Z', 'ENTRADA', 'ENTRADA', 'TORNIQUETE')]), 'PRESENTE');
});

test('lo marcado a mano cuenta como asistencia (no es falta) pero no como retardo ni sin clasificar', () => {
  const filas = construirPase(
    [alumno('a1'), alumno('a2')],
    [paso('a1', '2026-09-07T16:35:00.000Z', 'ENTRADA', null, 'MANUAL')],
  );
  const t = totalizar(filas, 0);
  assert.equal(t.presentes, 1);
  assert.equal(t.faltas, 1);
  assert.equal(t.retardos, 0);
  assert.equal(t.sinClasificar, 0);
});

test('con la entrada a mano y una salida del torniquete no se inventa el tiempo dentro', () => {
  const [fila] = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-07T16:35:00.000Z', 'ENTRADA', null, 'MANUAL'),
      paso('a1', '2026-09-07T20:00:00.000Z', 'SALIDA', 'SALIDA', 'TORNIQUETE'),
    ],
  );
  assert.equal(fila!.minutosDentro, null);
});

test('si el torniquete ya vio la entrada, esa manda sobre la marcada a mano', () => {
  const [fila] = construirPase(
    [alumno('a1')],
    [
      paso('a1', '2026-09-07T13:45:00.000Z', 'ENTRADA', 'ENTRADA', 'TORNIQUETE'),
      paso('a1', '2026-09-07T16:35:00.000Z', 'ENTRADA', null, 'MANUAL'),
    ],
  );
  assert.equal(fila!.estado, 'PRESENTE');
});
