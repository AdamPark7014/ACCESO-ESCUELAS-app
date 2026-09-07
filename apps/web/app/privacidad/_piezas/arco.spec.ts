/**
 * ARCO, comprobado: el reloj legal y el acta de borrado.
 *
 * El defecto que esta pantalla ya tuvo: el reloj de una solicitud arrancaba un
 * día tarde para lo presentado después de las 18:00 hora de México, porque el
 * «hoy» se sacaba cortando un ISO en UTC. México va en UTC−6, así que hay seis
 * horas cada día en las que la fecha UTC y la fecha del plantel no coinciden.
 * Un plazo de la LFPDPPP mal impreso por un día no es un detalle de formato.
 *
 * Aquí no se comprueba el cálculo de días hábiles —eso lo hace el servidor,
 * `escuela/dominio/arco.ts`, y allí está probado—. Lo que se comprueba es lo
 * único que esta capa decide con el calendario: **si una fecha ya pasó**, y
 * cómo se escribe.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import type { EstadoArco, TipoArco } from '@escuela/dominio';

import {
  COLOR_ESTADO,
  COLOR_PLAZO,
  ESTADO_ARCO,
  TIPO_ARCO,
  describirInventario,
  fechaLarga,
  fechaYHora,
  hoyIso,
  situacionDelPlazo,
  totalBorrado,
} from './arco';

/* ── Fábrica ───────────────────────────────────────────────────────────── */

function solicitud(d: {
  estado?: EstadoArco;
  venceRespuesta?: string;
  venceEjecucion?: string | null;
  enRiesgo?: boolean;
  prorrogaUsada?: boolean;
  hoy?: string;
}) {
  return {
    estado: d.estado ?? 'RECIBIDA',
    respondidaEn: null,
    ejecutadaEn: null,
    prorrogaUsada: d.prorrogaUsada ?? false,
    reloj: {
      venceRespuesta: d.venceRespuesta ?? '2026-10-28',
      venceEjecucion: d.venceEjecucion ?? null,
      enRiesgo: d.enRiesgo ?? false,
    },
    hoy: d.hoy ?? '2026-09-30',
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Qué día es hoy para el colegio

   Estos son los dos casos que rompieron el reloj legal.
   ══════════════════════════════════════════════════════════════════════════ */

test('una solicitud presentada a las siete de la tarde en México sigue siendo de hoy', () => {
  // 01:00Z del 1 de octubre son las 19:00 del 30 de septiembre en el plantel.
  // Cortar el ISO en UTC daba «2026-10-01» y el plazo arrancaba un día tarde.
  const sieteDeLaTarde = new Date('2026-10-01T01:00:00Z');
  assert.equal(hoyIso(sieteDeLaTarde), '2026-09-30');
  assert.notEqual(
    hoyIso(sieteDeLaTarde),
    sieteDeLaTarde.toISOString().slice(0, 10),
    'si estas dos coinciden es que alguien volvió a cortar el ISO en UTC',
  );
});

test('a las 23:59 del plantel todavía es el mismo día', () => {
  assert.equal(hoyIso(new Date('2026-10-01T05:59:00Z')), '2026-09-30');
});

test('a las 00:00 del plantel ya es el día siguiente, ni un minuto antes', () => {
  assert.equal(hoyIso(new Date('2026-10-01T06:00:00Z')), '2026-10-01');
});

test('un vencimiento se imprime en su día, no en el de la víspera', () => {
  // `new Date('2026-09-30')` es medianoche UTC, y en México eso es todavía
  // el 29. En un plazo legal impreso, ese día de menos es el que se defiende
  // ante el INAI.
  assert.equal(fechaLarga('2026-09-30'), 'miércoles, 30 de septiembre de 2026');
});

test('el servidor manda unas veces la fecha pelada y otras el ISO completo, y sale la misma', () => {
  assert.equal(fechaLarga('2026-09-30T23:00:00.000Z'), fechaLarga('2026-09-30'));
});

test('«recibida el…» se escribe en la hora del colegio, no en la de quien mira', () => {
  assert.equal(fechaYHora('2026-10-01T01:00:00Z'), '30 sep 2026, 7:00 p.m.');
});

/* ══════════════════════════════════════════════════════════════════════════
   Qué plazo corre
   ══════════════════════════════════════════════════════════════════════════ */

test('un expediente negado no corre ningún plazo, aunque el servidor lo marque en riesgo', () => {
  // `enRiesgo` del servidor no basta por sí solo para pintar en rojo: una
  // solicitud negada está cerrada y su reloj se paró.
  const s = situacionDelPlazo(solicitud({ estado: 'NEGADA', enRiesgo: true, hoy: '2026-12-31' }));
  assert.equal(s.gravedad, 'sin-plazo');
  assert.equal(s.cuando, null);
});

test('un expediente ya ejecutado tampoco corre plazo', () => {
  const s = situacionDelPlazo(solicitud({ estado: 'EJECUTADA', enRiesgo: true, hoy: '2026-12-31' }));
  assert.equal(s.gravedad, 'sin-plazo');
});

test('recién recibida corre el plazo de responder, con su artículo', () => {
  const s = situacionDelPlazo(solicitud({ estado: 'RECIBIDA', venceRespuesta: '2026-10-28' }));
  assert.equal(s.titulo, 'Plazo para responder al tutor');
  assert.equal(s.gravedad, 'holgado');
  assert.equal(s.cuando, '2026-10-28');
  assert.match(s.fundamento, /art\. 31/);
  assert.match(s.fundamento, /[Vv]einte días hábiles/);
});

test('con la prórroga usada, el fundamento lo dice: son veinte más veinte', () => {
  const s = situacionDelPlazo(solicitud({ estado: 'EN_TRAMITE', prorrogaUsada: true }));
  assert.match(s.fundamento, /ampliados/);
  assert.match(s.fundamento, /art\. 31/);
});

test('concedida ya no corre el plazo de responder: corre el de ejecutar', () => {
  const s = situacionDelPlazo(
    solicitud({ estado: 'CONCEDIDA', venceRespuesta: '2026-10-28', venceEjecucion: '2026-11-18' }),
  );
  assert.equal(s.titulo, 'Plazo para ejecutar lo concedido');
  assert.equal(s.cuando, '2026-11-18');
  assert.match(s.fundamento, /art\. 32/);
  assert.match(s.fundamento, /[Qq]uince días hábiles/);
});

test('el mismo día del vencimiento el plazo todavía no está vencido', () => {
  // La frontera exacta. Un expediente que vence hoy se atiende hoy; pintarlo
  // vencido manda a la coordinadora a redactar una disculpa que no toca.
  const s = situacionDelPlazo(solicitud({ venceRespuesta: '2026-09-30', hoy: '2026-09-30' }));
  assert.notEqual(s.gravedad, 'vencido');
});

test('el día siguiente al vencimiento sí está vencido', () => {
  const s = situacionDelPlazo(solicitud({ venceRespuesta: '2026-09-30', hoy: '2026-10-01' }));
  assert.equal(s.gravedad, 'vencido');
});

test('un vencimiento que llega como ISO completo no se da por vencido el mismo día', () => {
  // El servidor manda el vencimiento de dos formas y la comparación es
  // textual: «2026-09-30T00:00:00.000Z» tiene que seguir siendo hoy.
  const s = situacionDelPlazo(
    solicitud({ venceRespuesta: '2026-09-30T00:00:00.000Z', hoy: '2026-09-30' }),
  );
  assert.notEqual(s.gravedad, 'vencido');
});

test('un vencimiento como ISO completo del mes anterior sí sale vencido', () => {
  const s = situacionDelPlazo(
    solicitud({ venceRespuesta: '2026-09-30T00:00:00.000Z', hoy: '2026-10-01' }),
  );
  assert.equal(s.gravedad, 'vencido');
});

test('en riesgo pero no vencido se pinta ámbar, que no es lo mismo que rojo', () => {
  const s = situacionDelPlazo(solicitud({ enRiesgo: true, venceRespuesta: '2026-10-02' }));
  assert.equal(s.gravedad, 'en-riesgo');
  assert.notEqual(COLOR_PLAZO['en-riesgo'], COLOR_PLAZO.vencido);
});

test('lo vencido manda sobre lo «en riesgo»: no se rebaja a ámbar un plazo pasado', () => {
  const s = situacionDelPlazo(
    solicitud({ enRiesgo: true, venceRespuesta: '2026-09-01', hoy: '2026-09-30' }),
  );
  assert.equal(s.gravedad, 'vencido');
});

test('una concedida sin fecha de ejecución sigue en el plazo de ejecutar, y sin fecha no se pinta vencida', () => {
  // Esta prueba fijaba lo contrario, como defecto: `enEjecucion` exigía
  // `venceEjecucion !== null`, así que la concedida a la que le falta la fecha
  // caía a la rama de respuesta. Y como para conceder hay que haber respondido,
  // ese vencimiento está casi siempre en el pasado: la pantalla enseñaba en
  // rojo «Plazo para responder al tutor» sobre un expediente ya respondido, lo
  // contaba entre los vencidos del tablero y lo colaba en la vista «en riesgo o
  // vencidas».
  //
  // La expectativa cambió porque el plazo que corre lo decide el estado, no la
  // disponibilidad del dato: a una CONCEDIDA le queda el de ejecución (quince
  // días hábiles, art. 32). Que falte la fecha —`relojArco` no la calcula sin
  // `respondidaEn`— se dice sin fecha y en gris; inventar un vencimiento rojo
  // con el reloj del plazo anterior era peor que no saberlo.
  const s = situacionDelPlazo(
    solicitud({
      estado: 'CONCEDIDA',
      venceRespuesta: '2026-09-01',
      venceEjecucion: null,
      hoy: '2026-09-30',
    }),
  );
  assert.equal(s.titulo, 'Plazo para ejecutar lo concedido');
  assert.equal(s.cuando, null, 'sin fecha que enseñar: la pantalla pinta solo el título');
  assert.notEqual(s.gravedad, 'vencido');
  assert.match(s.fundamento, /art\. 32/);
});

test('una concedida sin fecha de ejecución tampoco se pinta en riesgo por el reloj de la respuesta', () => {
  // `relojArco` calcula `enRiesgo` contra `venceRespuesta` cuando no hay
  // `respondidaEn`. Ese aviso es del plazo anterior y aquí no aplica: sin fecha
  // de ejecución no hay cuenta atrás que enseñar, ni en rojo ni en ámbar.
  const s = situacionDelPlazo(
    solicitud({
      estado: 'CONCEDIDA',
      venceEjecucion: null,
      enRiesgo: true,
      venceRespuesta: '2026-10-02',
      hoy: '2026-09-30',
    }),
  );
  assert.equal(s.gravedad, 'holgado');
  assert.match(s.fundamento, /no se puede fechar/);
});

/* ══════════════════════════════════════════════════════════════════════════
   El vocabulario
   ══════════════════════════════════════════════════════════════════════════ */

test('solo la cancelación borra: es la única que se confirma en rojo', () => {
  const tipos: TipoArco[] = ['ACCESO', 'RECTIFICACION', 'CANCELACION', 'OPOSICION'];
  for (const t of tipos) {
    assert.ok(TIPO_ARCO[t], `falta la descripción de ${t}`);
    assert.notEqual(TIPO_ARCO[t].etiqueta, t, `${t} se está enseñando con la constante de Prisma`);
  }
  assert.equal(TIPO_ARCO.CANCELACION.destructiva, true);
  assert.deepEqual(
    tipos.filter((t) => TIPO_ARCO[t].destructiva),
    ['CANCELACION'],
  );
});

test('los tres estados abiertos dicen qué falta por hacer; los cerrados no piden nada', () => {
  const estados: EstadoArco[] = ['RECIBIDA', 'EN_TRAMITE', 'CONCEDIDA', 'NEGADA', 'EJECUTADA'];
  const abiertos = estados.filter((e) => ESTADO_ARCO[e].abierta);
  assert.deepEqual(abiertos, ['RECIBIDA', 'EN_TRAMITE', 'CONCEDIDA']);
  for (const e of estados) {
    assert.notEqual(ESTADO_ARCO[e].etiqueta, e, `${e} se está enseñando con la constante`);
    assert.equal(
      ESTADO_ARCO[e].siguiente !== '',
      ESTADO_ARCO[e].abierta,
      `${e}: solo un expediente abierto puede tener siguiente paso`,
    );
    assert.ok(COLOR_ESTADO[ESTADO_ARCO[e].tono], `${e} usa un tono sin color definido`);
  }
});

/* ══════════════════════════════════════════════════════════════════════════
   El acta de borrado
   ══════════════════════════════════════════════════════════════════════════ */

test('un acta vacía es una lista vacía, no un «{}» en la cara del usuario', () => {
  assert.deepEqual(describirInventario({}), []);
  assert.equal(totalBorrado({}), 0);
});

test('el acta se lee siempre en el mismo orden, llegue como llegue del servidor', () => {
  const alReves = describirInventario({ consentimientos: 3, persona: 1, alumno: 1 });
  assert.deepEqual(
    alReves.map((l) => l.etiqueta),
    ['Expediente del alumno', 'Ficha de la persona', 'Consentimientos firmados'],
  );
});

test('un conteo nuevo del servidor se enseña feo antes que ocultarlo, y va al final', () => {
  const lineas = describirInventario({ tareasEntregadas: 7, alumno: 1 });
  assert.deepEqual(
    lineas.map((l) => l.etiqueta),
    ['Expediente del alumno', 'tareasEntregadas'],
  );
  assert.equal(lineas[1]!.cantidad, 7);
});

test('un cero en la ficha de Hik-Connect avisa de que hay que borrarla a mano', () => {
  // Es la diferencia entre «no había nada que borrar» y «el borrado en la nube
  // del proveedor falló». El acta tiene que decirlo.
  const [linea] = describirInventario({ hctPersona: 0 });
  assert.equal(linea!.cantidad, 0);
  assert.match(linea!.nota ?? '', /a mano/);
});

test('el acta afirma que nunca hubo fotografías ni plantillas faciales', () => {
  const lineas = describirInventario({ photoData: 0, plantillasFaciales: 0 });
  for (const l of lineas) assert.match(l.nota ?? '', /Siempre 0/);
});

test('el total del acta suma todo lo borrado', () => {
  assert.equal(totalBorrado({ alumno: 1, persona: 1, consentimientos: 3, asistencias: 412 }), 417);
});

test('un conteo corrupto no convierte el total del acta en «NaN»', () => {
  assert.equal(totalBorrado({ alumno: 1, roto: Number.NaN, infinito: Number.POSITIVE_INFINITY }), 1);
});
