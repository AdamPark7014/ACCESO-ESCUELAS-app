/**
 * Quién da cada curso, comprobado.
 *
 * Lo que estas pruebas defienden es lo mismo que defendía el diagnóstico del
 * espinazo, un piso más abajo: la diferencia entre **«no hay nadie»** y **«no
 * se pudo mirar»**, y ahora además la diferencia entre **«ya terminó»** y
 * **«todavía no empieza»**.
 *
 * Las tres se pierden con un booleano, y las tres cuestan lo mismo cuando se
 * pierden: un director que ve un aula apagada y no sabe si tiene que asignar a
 * alguien, recargar la página o esperar al lunes.
 *
 * `ahora` entra por parámetro en todo el módulo justamente para esto: la
 * vigencia es una función del reloj, y una prueba que dependa del reloj de
 * quien la corre solo falla el día que a alguien se le ocurre correrla.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { AsignacionDeCurso, CursoDeLaPuestaEnMarcha } from '../../../lib/api';
import {
  PAPEL_LEGIBLE,
  aulaApagada,
  coberturaDelPlantel,
  consecuenciaDelCurso,
  estadoDeAsignacion,
  estadoDelCurso,
  filasDeCursos,
  frasesDeTerminar,
  ordenarAsignaciones,
  veElCurso,
  veredictoDeVigencia,
  vigenciaLegible,
  type EstadoDelCurso,
} from './docentes';

/* ── Fábricas ───────────────────────────────────────────────────────────── */

const AHORA = new Date('2026-09-08T15:00:00.000Z');

let contador = 0;

const asignacion = (
  papel: AsignacionDeCurso['papel'],
  desde: string,
  hasta: string | null = null,
  nombre = 'Ana Ruiz',
): AsignacionDeCurso => ({
  id: `a${(contador += 1)}`,
  usuario: { id: `u${contador}`, nombre, email: `${contador}@colegio.mx`, rol: 'DOCENTE' },
  papel,
  desde,
  hasta,
  // El `vigente` del servidor se rellena para que la fábrica sea fiel al tipo,
  // pero el módulo NO lo lee: lo recalcula. Si algún día empezara a leerlo,
  // estas pruebas dejarían de comprobar nada, así que aquí va a propósito el
  // valor equivocado.
  vigente: false,
});

const curso = (id: string, nombre: string): CursoDeLaPuestaEnMarcha => ({
  id,
  tenantId: 't',
  grupoId: `g-${id}`,
  nombre,
  materiaId: null,
  docenteUsuarioId: null,
  grupo: { id: `g-${id}`, nombre: '3.ºA', nivel: 'PRIMARIA' },
});

/** Formateador de prueba: la fecha suelta, sin depender de la tabla de locales. */
const dia = (iso: string) => iso.slice(0, 10);

/* ── Los tres sitios del tiempo ─────────────────────────────────────────── */

test('una asignación sin `hasta` que ya empezó está vigente', () => {
  const a = { desde: '2026-08-01T00:00:00.000Z', hasta: null };
  assert.equal(estadoDeAsignacion(a, AHORA), 'vigente');
  assert.equal(veElCurso(a, AHORA), true);
});

test('`hasta` es exclusivo: el instante exacto ya no ve el curso', () => {
  const justo = { desde: '2026-08-01T00:00:00.000Z', hasta: AHORA.toISOString() };
  assert.equal(estadoDeAsignacion(justo, AHORA), 'terminada');

  const unSegundoDespues = {
    desde: '2026-08-01T00:00:00.000Z',
    hasta: new Date(AHORA.getTime() + 1000).toISOString(),
  };
  assert.equal(estadoDeAsignacion(unSegundoDespues, AHORA), 'vigente');
});

test('lo que empieza mañana es «programada», no «terminada»', () => {
  // Es el caso que un booleano pierde: la suplencia que dirección acaba de
  // dejar guardada para octubre. Contarla como terminada la empuja a crear
  // otra igual.
  assert.equal(
    estadoDeAsignacion({ desde: '2026-10-01T00:00:00.000Z', hasta: null }, AHORA),
    'programada',
  );
  assert.equal(
    estadoDeAsignacion(
      { desde: '2026-10-01T00:00:00.000Z', hasta: '2026-11-01T00:00:00.000Z' },
      AHORA,
    ),
    'programada',
  );
});

test('una fecha ilegible se trata como terminada, nunca como vigente', () => {
  // Ante la duda, el aula apagada se ve y se arregla; el aula abierta de más
  // es un adulto viendo un grupo de menores que ya no le toca.
  assert.equal(estadoDeAsignacion({ desde: 'no-es-fecha', hasta: null }, AHORA), 'terminada');
  assert.equal(
    estadoDeAsignacion({ desde: '2026-01-01T00:00:00.000Z', hasta: 'ni-esto' }, AHORA),
    'terminada',
  );
});

/* ── La frase ───────────────────────────────────────────────────────────── */

test('la vigencia se dice con «deja de verlo», nunca «hasta el»', () => {
  const frase = vigenciaLegible(
    { desde: '2026-08-01T00:00:00.000Z', hasta: '2026-12-01T00:00:00.000Z' },
    AHORA,
    dia,
  );
  assert.equal(frase, 'Desde el 2026-08-01, deja de verlo el 2026-12-01');
});

test('cada estado tiene su frase, y la terminada habla en pasado', () => {
  assert.equal(
    vigenciaLegible({ desde: '2026-08-01T00:00:00.000Z', hasta: null }, AHORA, dia),
    'Desde el 2026-08-01, sin fecha de término',
  );
  assert.equal(
    vigenciaLegible({ desde: '2026-10-01T00:00:00.000Z', hasta: null }, AHORA, dia),
    'Empieza el 2026-10-01',
  );
  assert.equal(
    vigenciaLegible(
      { desde: '2026-03-01T00:00:00.000Z', hasta: '2026-05-01T00:00:00.000Z' },
      AHORA,
      dia,
    ),
    'Lo dio del 2026-03-01 al 2026-05-01, ya no lo ve',
  );
});

/* ── El orden ───────────────────────────────────────────────────────────── */

test('vigentes arriba, historia abajo, y el titular antes que el suplente', () => {
  const vencida = asignacion('TITULAR', '2026-01-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z');
  const suplente = asignacion('SUPLENTE', '2026-09-01T00:00:00.000Z');
  const titular = asignacion('TITULAR', '2026-08-01T00:00:00.000Z');
  const futura = asignacion('AUXILIAR', '2026-11-01T00:00:00.000Z');

  const orden = ordenarAsignaciones([vencida, suplente, titular, futura], AHORA).map((a) => a.id);
  assert.deepEqual(orden, [titular.id, suplente.id, futura.id, vencida.id]);
});

test('a igualdad de papel manda la más reciente', () => {
  const vieja = asignacion('SUPLENTE', '2026-02-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
  const nueva = asignacion('SUPLENTE', '2026-06-01T00:00:00.000Z', '2026-07-01T00:00:00.000Z');
  const orden = ordenarAsignaciones([vieja, nueva], AHORA).map((a) => a.id);
  assert.deepEqual(orden, [nueva.id, vieja.id]);
});

/* ── El estado del curso ────────────────────────────────────────────────── */

test('un curso sin ninguna fila es «sin-nadie», y con error es «ilegible»', () => {
  assert.equal(estadoDelCurso({ docentes: [] }, AHORA), 'sin-nadie');
  assert.equal(estadoDelCurso({ docentes: [], error: 'se cayó la red' }, AHORA), 'ilegible');
});

test('«no se pudo preguntar» NO cuenta como aula apagada', () => {
  // Es la línea que separa «asígnale a alguien» de «vuelve a intentarlo».
  assert.equal(aulaApagada('ilegible'), false);
  assert.equal(aulaApagada('sin-nadie'), true);
  assert.equal(aulaApagada('vencido'), true);
  assert.equal(aulaApagada('programado'), true);
  assert.equal(aulaApagada('cubierto'), false);
  assert.equal(aulaApagada('solo-apoyo'), false);
});

test('un auxiliar vigente sin titular es «solo-apoyo», no «cubierto»', () => {
  // El caso de `docente4@` en la base sembrada. Cubre hoy, pero si termina, el
  // curso se queda sin nadie: por eso no se pinta igual que un curso con
  // titular.
  const fila = { docentes: [asignacion('AUXILIAR', '2026-08-01T00:00:00.000Z')] };
  assert.equal(estadoDelCurso(fila, AHORA), 'solo-apoyo');
});

test('un titular vencido con auxiliar vigente sigue siendo «solo-apoyo»', () => {
  const fila = {
    docentes: [
      asignacion('TITULAR', '2026-01-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z'),
      asignacion('AUXILIAR', '2026-08-01T00:00:00.000Z'),
    ],
  };
  assert.equal(estadoDelCurso(fila, AHORA), 'solo-apoyo');
});

test('todas las asignaciones vencidas dejan el curso «vencido»', () => {
  // El caso de `docente5@`: la suplente cuya fecha ya pasó y que dejó de ver
  // el curso. La fila sigue ahí —es historia— pero el aula está apagada.
  const fila = {
    docentes: [asignacion('SUPLENTE', '2026-03-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z')],
  };
  assert.equal(estadoDelCurso(fila, AHORA), 'vencido');
});

test('si lo único que hay empieza más adelante, el curso está «programado»', () => {
  const fila = {
    docentes: [
      asignacion('TITULAR', '2026-01-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z'),
      asignacion('SUPLENTE', '2026-11-01T00:00:00.000Z'),
    ],
  };
  assert.equal(estadoDelCurso(fila, AHORA), 'programado');
});

test('un suplente con `hasta` futuro cubre el curso hoy', () => {
  // `docente2@` en la base sembrada.
  const fila = {
    docentes: [asignacion('SUPLENTE', '2026-09-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')],
  };
  assert.equal(estadoDelCurso(fila, AHORA), 'solo-apoyo');
});

test('cada estado explica su consecuencia y ninguno se queda mudo', () => {
  const estados: EstadoDelCurso[] = [
    'cubierto',
    'solo-apoyo',
    'vencido',
    'programado',
    'sin-nadie',
    'ilegible',
  ];
  for (const e of estados) {
    assert.ok(consecuenciaDelCurso(e).length > 20, `«${e}» se quedó sin frase`);
  }
  assert.match(consecuenciaDelCurso('ilegible'), /no quiere decir que no tenga maestro/i);
});

/* ── La lista completa ──────────────────────────────────────────────────── */

test('los cursos apagados salen arriba, y los cubiertos al final', () => {
  const cursos = [curso('c1', 'Zoología'), curso('c2', 'Álgebra'), curso('c3', 'Biología')];
  const censo = [
    { cursoId: 'c1', docentes: [] },
    { cursoId: 'c2', docentes: [asignacion('TITULAR', '2026-08-01T00:00:00.000Z')] },
    {
      cursoId: 'c3',
      docentes: [asignacion('SUPLENTE', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')],
    },
  ];

  const filas = filasDeCursos(cursos, censo, AHORA);
  assert.deepEqual(
    filas.map((f) => f.cursoId),
    ['c3', 'c1', 'c2'],
  );
  // «Biología» y «Zoología» comparten urgencia, así que entre ellos manda el
  // nombre: la lista tiene que ser estable de una carga a otra.
  assert.deepEqual(
    filas.slice(0, 2).map((f) => f.nombre),
    ['Biología', 'Zoología'],
  );
});

test('un curso que no salió en el censo es ilegible, no huérfano', () => {
  const filas = filasDeCursos([curso('c1', 'Historia')], [], AHORA);
  assert.equal(filas[0].estado, 'ilegible');
  assert.ok(filas[0].error);
});

test('la cobertura cuenta los apagados juntos y los ilegibles aparte', () => {
  const cursos = [
    curso('c1', 'Uno'),
    curso('c2', 'Dos'),
    curso('c3', 'Tres'),
    curso('c4', 'Cuatro'),
    curso('c5', 'Cinco'),
  ];
  const censo = [
    { cursoId: 'c1', docentes: [asignacion('TITULAR', '2026-08-01T00:00:00.000Z')] },
    { cursoId: 'c2', docentes: [asignacion('AUXILIAR', '2026-08-01T00:00:00.000Z')] },
    { cursoId: 'c3', docentes: [] },
    {
      cursoId: 'c4',
      docentes: [asignacion('SUPLENTE', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')],
    },
    { cursoId: 'c5', docentes: [], error: 'tiempo agotado' },
  ];

  assert.deepEqual(coberturaDelPlantel(filasDeCursos(cursos, censo, AHORA)), {
    cursos: 5,
    cubiertos: 1,
    soloApoyo: 1,
    apagados: 2,
    ilegibles: 1,
  });
});

/* ── El formulario ──────────────────────────────────────────────────────── */

test('la vigencia al revés se rechaza antes de salir del navegador', () => {
  assert.deepEqual(veredictoDeVigencia('2026-09-01', '2026-08-01'), {
    ok: false,
    mensaje: 'La fecha de término tiene que ser posterior a la de inicio.',
  });
  // Igual también: `hasta` es exclusivo, así que un mismo día es una
  // asignación que nunca estuvo viva. Es lo que responde `validarVigencia()`.
  assert.equal(veredictoDeVigencia('2026-09-01', '2026-09-01').ok, false);
  assert.deepEqual(veredictoDeVigencia('2026-09-01', '2026-09-02'), { ok: true });
  assert.deepEqual(veredictoDeVigencia('2026-09-01', ''), { ok: true });
  assert.equal(veredictoDeVigencia('', '2026-09-02').ok, false);
});

/* ── La confirmación de terminar ────────────────────────────────────────── */

test('terminar nunca se llama «eliminar» ni «borrar»', () => {
  const f = frasesDeTerminar('Ana Ruiz', 'SUPLENTE', 'Matemáticas 3.ºA', 0);
  const todo = `${f.titulo} ${f.descripcion} ${f.advertencia} ${f.textoConfirmar}`.toLowerCase();

  for (const prohibida of ['eliminar', 'elimina', 'suprimir', 'quitar del sistema']) {
    assert.ok(!todo.includes(prohibida), `la confirmación dice «${prohibida}»`);
  }
  // «no se borra» sí puede aparecer, y de hecho tiene que aparecer.
  assert.match(f.advertencia, /no se borra/i);
});

test('la confirmación nombra la consecuencia: se le apaga el aula', () => {
  const f = frasesDeTerminar('Ana Ruiz', 'TITULAR', 'Historia 2.ºB', 0);
  assert.match(f.descripcion, /deja de ver este curso/i);
  assert.match(f.descripcion, /no podrá pasar lista ni calificar/i);
  // Y avisa de que el curso se queda huérfano, que es la otra mitad del daño.
  assert.match(f.descripcion, /se queda sin maestro/i);
});

test('si queda alguien más dándolo, la confirmación lo dice y no alarma de más', () => {
  const uno = frasesDeTerminar('Ana Ruiz', 'AUXILIAR', 'Historia 2.ºB', 1);
  assert.match(uno.descripcion, /Queda otra persona/);
  assert.ok(!/se queda sin maestro/i.test(uno.descripcion));

  const varias = frasesDeTerminar('Ana Ruiz', 'AUXILIAR', 'Historia 2.ºB', 3);
  assert.match(varias.descripcion, /Quedan otras 3 personas/);
});

test('el papel se nombra en cristiano en la advertencia', () => {
  const f = frasesDeTerminar('Luis Paz', 'AUXILIAR', 'Química', 2);
  assert.ok(f.advertencia.includes(PAPEL_LEGIBLE.AUXILIAR.toLowerCase()));
});
