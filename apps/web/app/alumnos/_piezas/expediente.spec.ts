/**
 * El expediente, comprobado en lo que se dice mal con más facilidad.
 *
 * Las cuatro frases que aquí se prueban no son estilo: son datos. «Lo normal
 * en su salón es 0» acusa a un niño de algo que nadie midió; sumar los
 * retardos a las faltas le dice a una madre que su hijo no fue a clase el día
 * que llegó diez minutos tarde; y un promedio del ciclo entero puesto al lado
 * de las faltas de un mes es una comparación que no existe.
 *
 * La pieza es pura a propósito —cero React— para poder probarla con el
 * corredor `tsx --test` del proyecto.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { ExpedienteDelAlumno, TareaDelExpediente } from '../../../lib/api';
import {
  ESTADO_CARGO_LEGIBLE,
  MEDIO_LEGIBLE,
  PROPOSITO_LEGIBLE,
  agruparTareas,
  consentimientosVigentes,
  dondeVa,
  estadoDeLaTarea,
  lecturaDeAsistencia,
  lecturaDeTareas,
  lecturaDelPromedio,
  lecturaDelSaldo,
  puertaCerrada,
  situacionDelAlumno,
} from './expediente';

/* ── Fábricas ──────────────────────────────────────────────────────────── */

function asistencia(
  over: Partial<ExpedienteDelAlumno['asistencia']> = {},
): ExpedienteDelAlumno['asistencia'] {
  return {
    diasHabiles: 16,
    presentes: 14,
    faltas: 2,
    faltasJustificadas: 0,
    retardos: 0,
    faltasTipicasDelGrupo: null,
    diasSoloConMarcajeManual: 0,
    justificantes: [],
    ...over,
  };
}

function tarea(over: Partial<TareaDelExpediente> = {}): TareaDelExpediente {
  return {
    id: 't1',
    titulo: 'Fracciones',
    curso: 'Matemáticas',
    materia: 'Matemáticas',
    venceEn: '2026-09-01T00:00:00.000Z',
    entregada: false,
    enviadaEn: null,
    calificacion: null,
    observacion: null,
    calificadaEn: null,
    vencidaSinEntregar: false,
    ...over,
  };
}

const PERIODO = {
  nombre: '2026-T1',
  clave: '2026-T1',
  desde: '2026-08-16',
  hasta: '2026-09-07',
};

/* ── Asistencia ────────────────────────────────────────────────────────── */

test('sin nada con qué comparar, la pantalla se calla: null nunca es cero', () => {
  const l = lecturaDeAsistencia(asistencia({ faltasTipicasDelGrupo: null }));
  assert.equal(l.comparacion, null);
});

test('la comparación con el salón se escribe en singular cuando toca', () => {
  const uno = lecturaDeAsistencia(asistencia({ faltasTipicasDelGrupo: 1 }));
  assert.equal(uno.comparacion, 'lo normal en su salón es 1 día sin registro');

  const varios = lecturaDeAsistencia(asistencia({ faltasTipicasDelGrupo: 3 }));
  assert.equal(varios.comparacion, 'lo normal en su salón son 3 días sin registro');

  const cero = lecturaDeAsistencia(asistencia({ faltasTipicasDelGrupo: 0 }));
  assert.equal(cero.comparacion, 'lo normal en su salón son 0 días sin registro');
});

test('un retardo NO engorda las faltas: sale como matiz aparte', () => {
  const l = lecturaDeAsistencia(asistencia({ faltas: 1, retardos: 4 }));
  assert.equal(l.faltas, 1);
  assert.ok(l.matices.some((m) => m.includes('entró después del cierre 4 días')));
  assert.ok(!l.matices.some((m) => m.includes('falta')));
});

test('lo justificado se dice aparte y con la palabra «aparte»', () => {
  const l = lecturaDeAsistencia(asistencia({ faltas: 2, faltasJustificadas: 1 }));
  assert.equal(l.faltas, 2);
  assert.ok(l.matices[0]?.startsWith('1 día justificado'));
  assert.ok(l.matices[0]?.includes('aparte'));
});

test('el tono se decide contra su propio salón cuando hay con qué', () => {
  // Dos faltas donde lo normal son cuatro no es una alarma.
  assert.equal(lecturaDeAsistencia(asistencia({ faltas: 2, faltasTipicasDelGrupo: 4 })).tono, 'aviso');
  // Dos donde lo normal es cero, sí.
  assert.equal(lecturaDeAsistencia(asistencia({ faltas: 2, faltasTipicasDelGrupo: 0 })).tono, 'peligro');
  // Sin comparación, el umbral es tres.
  assert.equal(lecturaDeAsistencia(asistencia({ faltas: 2 })).tono, 'aviso');
  assert.equal(lecturaDeAsistencia(asistencia({ faltas: 3 })).tono, 'peligro');
  assert.equal(lecturaDeAsistencia(asistencia({ faltas: 0 })).tono, 'exito');
});

test('los días puestos a mano se dicen; nunca se descartan en silencio', () => {
  const sin = lecturaDeAsistencia(asistencia({ diasSoloConMarcajeManual: 0 }));
  assert.equal(sin.notaDeMarcajeManual, null);

  const con = lecturaDeAsistencia(asistencia({ diasSoloConMarcajeManual: 3 }));
  assert.ok(con.notaDeMarcajeManual?.includes('3'));
  assert.ok(con.notaDeMarcajeManual?.includes('a mano'));
  // Y se explica para qué NO valen.
  assert.ok(con.notaDeMarcajeManual?.includes('a qué hora'));
});

test('el denominador acompaña siempre a la cifra de faltas', () => {
  assert.equal(
    lecturaDeAsistencia(asistencia({ diasHabiles: 16 })).denominador,
    'de 16 días de clase en el periodo',
  );
  assert.equal(
    lecturaDeAsistencia(asistencia({ diasHabiles: 1 })).denominador,
    'de 1 día de clase en el periodo',
  );
});

/* ── Promedio ──────────────────────────────────────────────────────────── */

const academico = (
  over: Partial<ExpedienteDelAlumno['academico']> = {},
): ExpedienteDelAlumno['academico'] => ({
  promedioDelPeriodo: 85,
  materias: [
    { cursoId: 'c1', curso: 'Mate', materia: 'Mate', valor: 80, aprobatoria: true, comentario: '' },
    { cursoId: 'c2', curso: 'Español', materia: null, valor: 90, aprobatoria: true, comentario: '' },
  ],
  porPeriodo: [],
  boletas: [],
  ...over,
});

test('el promedio se enseña con el nombre de su tramo al lado', () => {
  const l = lecturaDelPromedio(academico(), PERIODO);
  assert.equal(l.valor, 85);
  assert.equal(l.tono, 'exito');
  assert.ok(l.ayuda.includes('2026-T1'));
});

test('sin catálogo de periodos no se enseña promedio, y se dice por qué', () => {
  const l = lecturaDelPromedio(
    academico({ promedioDelPeriodo: null, materias: [] }),
    { ...PERIODO, nombre: '2026-2027', clave: null },
  );
  assert.equal(l.valor, null);
  assert.ok(l.ayuda.includes('bimestres o trimestres'));
});

test('con tramo pero sin capturas, el motivo es otro', () => {
  const l = lecturaDelPromedio(academico({ promedioDelPeriodo: null, materias: [] }), PERIODO);
  assert.equal(l.valor, null);
  assert.ok(l.ayuda.includes('Nadie ha capturado'));
});

test('cuando hay materias reprobadas, la ayuda las cuenta en vez de contar todas', () => {
  const l = lecturaDelPromedio(
    academico({
      promedioDelPeriodo: 55,
      materias: [
        { cursoId: 'c1', curso: 'Mate', materia: null, valor: 40, aprobatoria: false, comentario: '' },
        { cursoId: 'c2', curso: 'Español', materia: null, valor: 70, aprobatoria: true, comentario: '' },
      ],
    }),
    PERIODO,
  );
  assert.equal(l.tono, 'peligro');
  assert.ok(l.ayuda.startsWith('1 materia por debajo'));
});

/* ── Tareas ────────────────────────────────────────────────────────────── */

test('las tareas se agrupan por lo que hay que hacer con ellas', () => {
  const g = agruparTareas([
    tarea({ id: 'a', vencidaSinEntregar: true }),
    tarea({ id: 'b' }),
    tarea({ id: 'c', entregada: true, calificacion: 90 }),
    tarea({ id: 'd', entregada: true }),
  ]);
  assert.deepEqual(g.atrasadas.map((t) => t.id), ['a']);
  assert.deepEqual(g.porEntregar.map((t) => t.id), ['b']);
  assert.deepEqual(g.entregadas.map((t) => t.id), ['c', 'd']);
});

test('el estado de una tarea distingue «sin revisar» de «sin entregar»', () => {
  assert.equal(estadoDeLaTarea(tarea({ vencidaSinEntregar: true })), 'Se le pasó');
  assert.equal(estadoDeLaTarea(tarea()), 'Todavía no la entrega');
  assert.equal(estadoDeLaTarea(tarea({ entregada: true })), 'Entregada, sin revisar');
  assert.equal(estadoDeLaTarea(tarea({ entregada: true, calificacion: 88 })), 'Entregada · 88');
});

test('un cero de calificación no se confunde con «sin revisar»', () => {
  assert.equal(estadoDeLaTarea(tarea({ entregada: true, calificacion: 0 })), 'Entregada · 0');
});

test('sin tareas, el indicador no acusa a nadie', () => {
  const l = lecturaDeTareas({
    total: 0,
    entregadas: 0,
    sinEntregar: 0,
    vencidasSinEntregar: 0,
    sinCalificar: 0,
    listadas: 0,
    lista: [],
  });
  assert.equal(l.tono, 'neutro');
  assert.ok(l.ayuda.includes('todavía no le han dejado'));
});

test('el indicador de tareas cuenta lo que se le pasó, no lo que le queda', () => {
  const l = lecturaDeTareas({
    total: 9,
    entregadas: 5,
    sinEntregar: 4,
    vencidasSinEntregar: 2,
    sinCalificar: 1,
    listadas: 9,
    lista: [],
  });
  assert.equal(l.valor, 2);
  assert.equal(l.tono, 'peligro');
  assert.ok(l.ayuda.includes('entregó 5'));
});

/* ── Dinero ────────────────────────────────────────────────────────────── */

const dinero = (
  over: Partial<NonNullable<ExpedienteDelAlumno['dinero']>> = {},
): ExpedienteDelAlumno['dinero'] => ({
  colegiaturas: {
    vencidoCentavos: 390_000,
    porVencerCentavos: 390_000,
    vencidos: 1,
    cargos: [
      { id: 'cf1', descripcion: 'Colegiatura noviembre', periodo: '2026-11', venceEn: '2026-11-11', estado: 'VENCIDO', montoCentavos: 390_000, pagadoEn: null },
      { id: 'cf2', descripcion: 'Colegiatura diciembre', periodo: '2026-12', venceEn: '2026-12-11', estado: 'PENDIENTE', montoCentavos: 390_000, pagadoEn: null },
    ],
  },
  saldoPendienteCentavos: 30_000,
  moneda: 'MXN',
  pendientes: 1,
  pagados: 0,
  cargos: [
    {
      id: 'cg1',
      ciclo: '2026-2027',
      estado: 'PENDIENTE',
      quienPaga: 'FAMILIA',
      montoCentavos: 30_000,
      moneda: 'MXN',
      pagadoEn: null,
      condonadoEn: null,
      motivoCondonacion: null,
      pagoSimulado: false,
    },
  ],
  ...over,
});

test('cuando el rol no ve el dinero, el saldo es null y no cero', () => {
  // Cero pesos y «no te lo enseñamos» son dos cosas distintas, y pintarlas
  // igual le diría a un maestro que la familia está al corriente.
  const l = lecturaDelSaldo(null);
  assert.equal(l.centavos, null);
});

test('sin colegiaturas emitidas el saldo es cero y se dice', () => {
  const l = lecturaDelSaldo(
    dinero({ colegiaturas: { vencidoCentavos: 0, porVencerCentavos: 0, vencidos: 0, cargos: [] } }),
  );
  assert.equal(l.centavos, 0);
  assert.ok(l.ayuda.includes('no tiene colegiaturas emitidas'));
});

test('con colegiaturas vencidas, el saldo es lo vencido y el tono avisa', () => {
  const l = lecturaDelSaldo(dinero());
  assert.equal(l.centavos, 390_000);
  assert.equal(l.tono, 'aviso');
  assert.equal(l.ayuda, '1 colegiatura vencida · $3,900 por vencer');
});

test('la cuota de la plataforma ya no se lee como colegiatura vencida', () => {
  // Auditoría 04-12-2026: un alumno con mensualidades vencidas salía «nada pendiente» porque
  // el saldo salía de la cuota de $300. Y al revés: la cuota no debe pintar deuda de colegiatura.
  const l = lecturaDelSaldo(
    dinero({ colegiaturas: { vencidoCentavos: 0, porVencerCentavos: 0, vencidos: 0, cargos: [{ id: 'x', descripcion: 'Colegiatura', periodo: '2026-10', venceEn: '2026-10-11', estado: 'PAGADO', montoCentavos: 390_000, pagadoEn: '2026-10-05' }] } }),
  );
  assert.equal(l.centavos, 0);
  assert.equal(l.tono, 'exito');
});

test('los estados del cargo se escriben en cristiano', () => {
  assert.equal(ESTADO_CARGO_LEGIBLE.PENDIENTE, 'Por pagar');
  assert.equal(ESTADO_CARGO_LEGIBLE.VENCIDO, 'Vencida');
  // Ni un solo nombre de enum se escapa a la pantalla.
  for (const texto of Object.values(ESTADO_CARGO_LEGIBLE)) {
    assert.ok(!/^[A-Z_]+$/.test(texto), `«${texto}» parece un enum`);
  }
});

/* ── Permisos ──────────────────────────────────────────────────────────── */

test('los propósitos se dicen como se habla de un hijo', () => {
  assert.equal(PROPOSITO_LEGIBLE.FACIAL_BIOMETRICO, 'Entrar con la cara');
  for (const texto of Object.values(PROPOSITO_LEGIBLE)) {
    assert.ok(!/_/.test(texto), `«${texto}» arrastra un identificador`);
  }
  for (const texto of Object.values(MEDIO_LEGIBLE)) {
    assert.ok(!/_/.test(texto), `«${texto}» arrastra un identificador`);
  }
});

test('una firma revocada no cuenta como autorización vigente', () => {
  const base = {
    proposito: 'FACIAL_BIOMETRICO' as const,
    medio: 'PORTAL_TUTOR' as const,
    otorgadoEn: '2026-08-01T00:00:00.000Z',
    tutor: { id: 't1', nombre: 'Rosa' },
    avisoVersion: '1.0',
  };
  const vivos = consentimientosVigentes([
    { ...base, id: 'c1', estado: 'OTORGADO', revocadoEn: null },
    { ...base, id: 'c2', estado: 'REVOCADO', revocadoEn: '2026-09-01T00:00:00.000Z' },
  ]);
  assert.deepEqual(vivos.map((c) => c.id), ['c1']);
});

/* ── Puertas cerradas ──────────────────────────────────────────────────── */

test('un tutor que abre el expediente de otro niño lee una frase, no un código', () => {
  const p = puertaCerrada(403, 'TUTOR');
  assert.ok(p);
  assert.equal(p.titulo, 'Este expediente no es de tu familia');
  assert.equal(p.volverA, '/familia');
  assert.ok(!/403|Forbidden|expediente no pertenece/i.test(p.descripcion));
});

test('a un docente se le explica que la asignación manda, no el capricho', () => {
  const p = puertaCerrada(403, 'DOCENTE');
  assert.ok(p);
  assert.equal(p.titulo, 'Este alumno no está en tus grupos');
  assert.ok(p.descripcion.includes('dirección'));
  assert.equal(p.volverA, '/alumnos');
});

test('a operación se le dice quién sí, y no se le ofrece a dónde ir', () => {
  const p = puertaCerrada(403, 'OPERADOR');
  assert.ok(p);
  assert.equal(p.volverA, null);
});

test('un 404 no se confunde con un 403: son dos conversaciones distintas', () => {
  const tutor = puertaCerrada(404, 'TUTOR');
  assert.equal(tutor?.titulo, 'No encontramos a ese alumno');
  assert.equal(tutor?.volverA, '/familia');

  const admin = puertaCerrada(404, 'ADMIN');
  assert.equal(admin?.volverA, '/alumnos');
});

test('un fallo del servidor no se disfraza de puerta cerrada', () => {
  assert.equal(puertaCerrada(500, 'ADMIN'), null);
  assert.equal(puertaCerrada(undefined, 'ADMIN'), null);
});

/* ── Encabezado ────────────────────────────────────────────────────────── */

const alumno = (
  over: Partial<ExpedienteDelAlumno['alumno']> = {},
): ExpedienteDelAlumno['alumno'] => ({
  id: 'al-1',
  nombre: 'Ana López',
  nivel: 'PRIMARIA',
  activo: true,
  credencialAlterna: false,
  grupo: { id: 'g1', nombre: '3o Primaria A' },
  ciclo: { id: 'ci1', nombre: '2026-2027' },
  inscritoEn: '2026-08-01T00:00:00.000Z',
  ...over,
});

test('una baja se dice, no se esconde', () => {
  assert.deepEqual(situacionDelAlumno(alumno()), { texto: 'Inscrito', tono: 'exito' });
  assert.deepEqual(situacionDelAlumno(alumno({ activo: false })), {
    texto: 'Dado de baja',
    tono: 'aviso',
  });
});

test('sin grupo se escribe «Sin grupo asignado», no un hueco', () => {
  assert.equal(dondeVa(alumno(), 'Primaria'), '3o Primaria A · Primaria');
  assert.equal(dondeVa(alumno({ grupo: null }), 'Primaria'), 'Sin grupo asignado · Primaria');
});
