/**
 * La lista de llamadas, comprobada.
 *
 * Estas pruebas persiguen las tres maneras concretas en que esta pantalla
 * puede mandar a dirección a hacer la llamada equivocada —o a no hacer la que
 * hacía falta—, y ninguna de las tres la ve `tsc`: en las tres el tipo es
 * correcto y el valor es un `boolean`.
 *
 *   1. Llamar a una familia que YA tiene su aviso (`YA_AVISADO` llega con
 *      `avisado: false`, que se lee al revés).
 *   2. NO llamar a una familia a la que nadie va a avisar porque un candado
 *      retuvo el aviso a propósito (`avisado: false` con motivo de candado).
 *   3. Dar por avisado a quien solo es avisable: mientras el cron esté apagado
 *      y nadie pulse «Encolar avisos», `avisado: true` no ha mandado nada.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { AusenteDelDia } from '../../../lib/api';
import {
  CRITERIOS_VACIOS,
  SIN_GRUPO_FILTRO,
  filaCsvAusente,
  filtrarAusentes,
  opcionesDeAusentes,
  descartesLegibles,
  explicacionesDelServidor,
  leerCola,
  ordenarAusentes,
  sinPasosEseDia,
  porLlamar,
  situacionDe,
  titular,
} from './ausentes';

/* ── Fábrica ───────────────────────────────────────────────────────────── */

function ausente(parcial: Partial<AusenteDelDia> = {}): AusenteDelDia {
  return {
    alumnoId: parcial.alumnoId ?? 'al-1',
    nombre: parcial.nombre ?? 'Ana Ramírez',
    nivel: parcial.nivel ?? 'PRIMARIA',
    grupo: parcial.grupo === undefined ? '3.º A' : parcial.grupo,
    horaCorte: parcial.horaCorte ?? '08:15',
    avisado: parcial.avisado ?? false,
    motivoRetencion: parcial.motivoRetencion ?? null,
    // `=== undefined` y no `??`: `tutor: null` es un caso real —el expediente
    // sin ningún adulto— y con `??` la fábrica lo repondría al de por omisión,
    // que es justo la prueba que no se podría escribir.
    tutor:
      parcial.tutor === undefined
        ? { id: 'tu-1', nombre: 'Marisol Ramírez', telefono: '+52 222 111 2233' }
        : parcial.tutor,
  };
}

/* ── La trampa número uno: YA_AVISADO ──────────────────────────────────── */

test('«ya avisado» llega con avisado:false y NO es una llamada pendiente', () => {
  const fila = ausente({ avisado: false, motivoRetencion: 'YA_AVISADO' });
  const s = situacionDe(fila);

  assert.equal(s.clave, 'YA_AVISADO');
  assert.equal(s.hayQueLlamar, false);
  assert.equal(s.color, 'success');
  // Lo contrario —fiarse del nombre del campo— pondría a esta familia en la
  // lista de llamadas y dirección telefonearía para repetir lo ya dicho.
  assert.deepEqual(porLlamar([fila]), []);
});

test('el titular separa «ya avisado» de «hay que llamar», que el servidor mete en el mismo saco', () => {
  // Para el servidor los dos son `retenidas`: los dos están bloqueados.
  const filas = [
    ausente({ alumnoId: 'a', motivoRetencion: 'YA_AVISADO' }),
    ausente({ alumnoId: 'b', motivoRetencion: 'SIN_TUTOR' }),
    ausente({ alumnoId: 'c', motivoRetencion: 'PUERTAS_EN_RIESGO' }),
    ausente({ alumnoId: 'd', avisado: true }),
  ];

  assert.deepEqual(titular(filas), {
    ausencias: 4,
    yaAvisados: 1,
    porAvisar: 1,
    porLlamar: 2,
  });
});

/* ── La trampa número dos: un candado no es un olvido ──────────────────── */

test('cada candado se explica con su motivo, no se esconde detrás de un rojo genérico', () => {
  const motivos = ['PUERTAS_EN_RIESGO', 'CONCENTRACION_PLANTEL', 'CONCENTRACION_GRUPO'];
  const textos = new Set<string>();

  for (const motivo of motivos) {
    const s = situacionDe(ausente({ motivoRetencion: motivo }));
    assert.equal(s.clave, 'RETENIDO');
    assert.equal(s.hayQueLlamar, true, `${motivo} deja a la familia sin enterarse`);
    // Ni la constante del dominio en mayúsculas ni la misma frase para los tres.
    assert.ok(!s.texto.includes('_'), `${motivo} se enseña en castellano`);
    assert.ok(s.explicacion.length > 40, `${motivo} dice POR QUÉ se retuvo`);
    textos.add(s.explicacion);
  }

  assert.equal(textos.size, 3, 'los tres candados no dicen lo mismo');
});

test('sin tutor vinculado se llama, y el aviso rojo es correcto: nadie lo va a avisar nunca', () => {
  const s = situacionDe(ausente({ motivoRetencion: 'SIN_TUTOR' }));
  assert.equal(s.hayQueLlamar, true);
  assert.equal(s.color, 'error');
});

test('un motivo que esta pantalla no conoce se enseña tal cual y cuenta como llamada', () => {
  // El día que el servidor añada un cuarto candado, el nombre nuevo se ve en
  // pantalla en vez de desaparecer, y la ausencia no se da por resuelta.
  const s = situacionDe(ausente({ motivoRetencion: 'CANDADO_NUEVO' }));
  assert.equal(s.hayQueLlamar, true);
  assert.ok(s.texto.includes('CANDADO_NUEVO'));
});

test('un ausente sin motivo y sin avisar no se da por resuelto en silencio', () => {
  const s = situacionDe(ausente({ avisado: false, motivoRetencion: null }));
  assert.equal(s.hayQueLlamar, true);
});

/* ── La trampa número tres: avisable no es avisado ─────────────────────── */

test('«avisado: true» es «por avisar», no «avisado»: el cron está apagado por omisión', () => {
  const s = situacionDe(ausente({ avisado: true }));

  assert.equal(s.clave, 'POR_AVISAR');
  assert.equal(s.hayQueLlamar, false);
  // El rótulo no puede decir que la familia ya lo sabe.
  assert.ok(!/ya/i.test(s.texto), `«${s.texto}» no debe afirmar que ya salió`);
});

test('lo que SALIÓ de verdad se lee de la cola, no de «avisadas»', () => {
  const cola = leerCola({ total: 5, porEstado: { ENVIADO: 3, PENDIENTE: 1, FALLIDO: 1 } });

  assert.equal(cola.total, 5);
  assert.equal(cola.pendientes, 1);
  assert.equal(cola.conProblema, 1);
  assert.ok(cola.texto.includes('3 enviados'));
  assert.ok(cola.texto.includes('1 por enviar'), 'se dice qué falta, no el estado de la base');
});

test('una cola vacía no inventa texto ni cuenta problemas', () => {
  const cola = leerCola({ total: 0, porEstado: {} });
  assert.equal(cola.texto, '');
  assert.equal(cola.conProblema, 0);
});

test('la cola ausente de la respuesta no revienta y se lee como cero', () => {
  const cola = leerCola(undefined);
  assert.deepEqual(cola, { total: 0, texto: '', conProblema: 0, pendientes: 0 });
});

test('un descartado cuenta como problema: se dejó de intentar a propósito y nadie recibió nada', () => {
  const cola = leerCola({ total: 2, porEstado: { DESCARTADO: 2 } });
  assert.equal(cola.conProblema, 2);
});

/* ── El orden en que se hacen las llamadas ─────────────────────────────── */

test('primero quien hay que llamar, luego por grupo y por nombre', () => {
  const filas = [
    ausente({ alumnoId: '1', nombre: 'Zoe Ruiz', grupo: '1.º A', motivoRetencion: 'YA_AVISADO' }),
    ausente({ alumnoId: '2', nombre: 'Beto Paz', grupo: '2.º B', motivoRetencion: 'SIN_TUTOR' }),
    ausente({ alumnoId: '3', nombre: 'Ana Paz', grupo: '2.º B', motivoRetencion: 'SIN_TUTOR' }),
    ausente({ alumnoId: '4', nombre: 'Iván Gil', grupo: '1.º A', motivoRetencion: 'SIN_TUTOR' }),
  ];

  assert.deepEqual(
    ordenarAusentes(filas).map((a) => a.alumnoId),
    ['4', '3', '2', '1'],
  );
});

test('el alumno sin grupo va al final de las llamadas, no encabezándolas', () => {
  const filas = [
    ausente({ alumnoId: 'sin', nombre: 'Ana', grupo: null, motivoRetencion: 'SIN_TUTOR' }),
    ausente({ alumnoId: 'con', nombre: 'Zoe', grupo: '1.º A', motivoRetencion: 'SIN_TUTOR' }),
  ];

  // Un `''` por grupo ordenaba antes que cualquier letra y dejaba los dos
  // casos raros del plantel encabezando la lista de trabajo.
  assert.deepEqual(
    ordenarAusentes(filas).map((a) => a.alumnoId),
    ['con', 'sin'],
  );
});

test('ordenar no toca el arreglo que le dan', () => {
  const filas = [ausente({ alumnoId: 'b', nombre: 'B' }), ausente({ alumnoId: 'a', nombre: 'A' })];
  const copia = filas.map((f) => f.alumnoId);
  ordenarAusentes(filas);
  assert.deepEqual(
    filas.map((f) => f.alumnoId),
    copia,
  );
});

test('un día sin ausencias no da ni titular ni llamadas', () => {
  assert.deepEqual(titular([]), {
    ausencias: 0,
    yaAvisados: 0,
    porAvisar: 0,
    porLlamar: 0,
  });
  assert.deepEqual(porLlamar([]), []);
  assert.deepEqual(ordenarAusentes([]), []);
});

/* ── El «por qué» del servidor se reutiliza, no se reescribe ───────────── */

test('la explicación con cifras la pone el servidor y se indexa por motivo', () => {
  const mapa = explicacionesDelServidor([
    {
      motivo: 'CONCENTRACION_GRUPO',
      cuantos: 12,
      detalle: '3.º A: 12 de 15 ausentes (80 %, umbral 60 %).',
      alumnos: ['Ana', 'Beto'],
    },
  ]);

  assert.equal(mapa.get('CONCENTRACION_GRUPO'), '3.º A: 12 de 15 ausentes (80 %, umbral 60 %).');
  assert.equal(mapa.get('SIN_TUTOR'), undefined);
});

/* ── Lo que ni siquiera contó como ausencia ────────────────────────────── */

test('los descartes se leen en castellano, ordenados y sin ceros', () => {
  const lista = descartesLegibles({
    ALUMNO_INACTIVO: 0,
    DIA_NO_LABORABLE: 0,
    AUN_NO_ES_HORA: 40,
    TIENE_ENTRADA: 150,
    JUSTIFICADO: 3,
  });

  assert.deepEqual(
    lista.map((d) => d.motivo),
    ['TIENE_ENTRADA', 'AUN_NO_ES_HORA', 'JUSTIFICADO'],
  );
  assert.equal(lista[2].texto, 'con justificante');
  assert.ok(lista.every((d) => d.cuantos > 0), 'un cero no se pinta');
});

test('un justificante no es una ausencia: sale en descartes, no en la lista de llamadas', () => {
  // El alumno justificado ni siquiera llega a `detalle`; el servidor lo
  // descarta antes. Esta prueba fija esa frontera para que nadie «arregle»
  // la pantalla metiendo los justificados en la lista nominal.
  const lista = descartesLegibles({ JUSTIFICADO: 2 });
  assert.equal(lista[0].texto, 'con justificante');
  assert.deepEqual(porLlamar([]), []);
});

test('descartes sin datos no revienta', () => {
  assert.deepEqual(descartesLegibles(undefined), []);
});

/* ── Filtrar y exportar ────────────────────────────────────────────────── */

const LISTA = [
  ausente({ alumnoId: '1', nombre: 'Ana Gómez', grupo: '3o Primaria B', nivel: 'PRIMARIA' }),
  ausente({ alumnoId: '2', nombre: 'Luis Pérez', grupo: '1o Secundaria A', nivel: 'SECUNDARIA', motivoRetencion: 'YA_AVISADO' }),
  ausente({ alumnoId: '3', nombre: 'Sofía Ruiz', grupo: null, nivel: 'PRIMARIA', avisado: true }),
];

test('sin criterios no se esconde a nadie', () => {
  assert.equal(filtrarAusentes(LISTA, CRITERIOS_VACIOS).length, 3);
});

test('la búsqueda ignora acentos y mira también al tutor', () => {
  assert.deepEqual(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, busqueda: 'gomez' }).map((a) => a.alumnoId), ['1']);
  // El tutor por omisión de la fábrica se llama Marisol Ramírez.
  assert.equal(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, busqueda: 'ramirez' }).length, 3);
  assert.deepEqual(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, busqueda: 'ana 3o' }).map((a) => a.alumnoId), ['1']);
});

test('«por llamar» deja fuera a los ya avisados y a los que pasan a la cola', () => {
  const r = filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, llamada: 'por-llamar' });
  assert.deepEqual(r.map((a) => a.alumnoId), ['1']);
  const av = filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, llamada: 'avisados' });
  assert.deepEqual(av.map((a) => a.alumnoId), ['2', '3']);
});

test('nivel, grupo y «sin grupo» filtran por igual', () => {
  assert.equal(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, nivel: 'PRIMARIA' }).length, 2);
  assert.deepEqual(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, grupo: SIN_GRUPO_FILTRO }).map((a) => a.alumnoId), ['3']);
  assert.deepEqual(filtrarAusentes(LISTA, { ...CRITERIOS_VACIOS, grupo: '3o Primaria B' }).map((a) => a.alumnoId), ['1']);
});

test('las opciones salen en orden escolar y avisan si hay alumnos sin grupo', () => {
  const o = opcionesDeAusentes(LISTA);
  assert.deepEqual(o.niveles, ['PRIMARIA', 'SECUNDARIA']);
  assert.deepEqual(o.grupos, ['1o Secundaria A', '3o Primaria B']);
  assert.equal(o.haySinGrupo, true);
});

test('la fila del CSV lleva la situación en castellano y el teléfono', () => {
  const f = filaCsvAusente(LISTA[0]!);
  assert.equal(f.situacion, 'Sin clasificar');
  assert.equal(f.hayQueLlamar, true);
  assert.equal(f.telefono, '+52 222 111 2233');
  assert.equal(filaCsvAusente(LISTA[2]!).grupo, 'Sin grupo asignado');
});

/* ── ¿Hay con qué afirmar una falta? (B-20) ───────────────────────────── */

test('sin ni un paso en el plantel no hay con qué afirmar faltas: es la regla de Asistencia', () => {
  assert.equal(sinPasosEseDia({ alumnos: { evaluables: 293, conMarcaje: 0 } }), true);
});

test('con algún paso registrado, las faltas sí se cuentan', () => {
  assert.equal(sinPasosEseDia({ alumnos: { evaluables: 293, conMarcaje: 1 } }), false);
  assert.equal(sinPasosEseDia({ alumnos: { evaluables: 293, conMarcaje: 280 } }), false);
});

test('un día sin alumnos que evaluar (fin de semana, no laborable) no es «sin pasos»', () => {
  assert.equal(sinPasosEseDia({ alumnos: { evaluables: 0, conMarcaje: 0 } }), false);
});

test('si el resumen no llegó no se afirma nada: ni «sin pasos» ni lo contrario', () => {
  assert.equal(sinPasosEseDia(null), false);
  assert.equal(sinPasosEseDia(undefined), false);
  assert.equal(sinPasosEseDia({}), false);
});
