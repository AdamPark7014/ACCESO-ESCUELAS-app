import dayjs, { type Dayjs } from 'dayjs';
import type { EventoCalendarioConCurso } from '@escuela/dominio';

import {
  correrDias,
  diaYMes,
  fechaEscolarDeHoy,
  fechaLarga as fechaLargaEscolar,
  hora as horaEscolar,
  mesYAnio as mesYAnioEscolar,
  minutosDelDia,
  rangoDeHoras,
} from '../../../lib/reloj';

/**
 * La aritmética de un mes de calendario.
 *
 * Vive aparte de la pantalla porque es lo único de aquí que se puede razonar
 * sin pintar nada: cuántas semanas tiene la cuadrícula, qué día cae en cada
 * casilla, y en qué casillas hay que dibujar un evento.
 *
 * Dos decisiones que no son obvias:
 *
 * 1. **La semana empieza en lunes.** El calendario escolar mexicano se piensa
 *    de lunes a viernes con el fin de semana al final; `dayjs().day()` cuenta
 *    desde el domingo, así que en todo este archivo se usa `indiceLunes()`.
 *
 * 2. **El día de un evento es su día EN EL PLANTEL.** Las fechas llegan como
 *    ISO con zona (`2026-09-21T00:00:00.000Z`), y ese instante es el 20 de
 *    septiembre a las 18:00 en el centro de México. Si se recortaran los diez
 *    primeros caracteres de la cadena —que es lo que apetece hacer— la junta de
 *    padres saldría un día tarde.
 *
 *    Este archivo lo hacía con `dayjs(iso).format('YYYY-MM-DD')`, que resuelve
 *    ese caso pero contra la zona **del navegador**, no la del colegio. Es el
 *    mismo error por el otro lado: desde un portátil en hora de Madrid, ese
 *    mismo instante cae el 21 y la junta vuelve a salir un día tarde. El día de
 *    un evento sale ahora de `fechaEscolarDeHoy()`, que mira desde el plantel;
 *    la aritmética del mes —qué casillas tiene la cuadrícula— se queda en
 *    dayjs, porque una vez fijada el ancla eso ya no depende de ninguna zona.
 */

/** 0 = lunes … 6 = domingo. */
export function indiceLunes(d: Dayjs): number {
  return (d.day() + 6) % 7;
}

export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const DIAS_SEMANA_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export const CLAVE = 'YYYY-MM-DD';

export interface Casilla {
  /** `YYYY-MM-DD` local. Es la llave con la que se buscan los eventos. */
  clave: string;
  dia: number;
  /** `false` en los días de relleno del mes anterior o el siguiente. */
  delMes: boolean;
  esHoy: boolean;
  finDeSemana: boolean;
}

/**
 * Las casillas de la cuadrícula, siempre completas: de lunes a domingo, con el
 * relleno de los meses vecinos. Cuatro, cinco o seis semanas según el mes — no
 * se fuerzan seis, porque una fila vacía al final es una fila que el ojo tiene
 * que descartar cada vez.
 */
export function rejillaDeMes(ancla: Dayjs, claveHoy: string = fechaEscolarDeHoy()): Casilla[] {
  const primero = ancla.startOf('month');
  const ultimo = ancla.endOf('month');
  const inicio = primero.subtract(indiceLunes(primero), 'day');
  const fin = ultimo.add(6 - indiceLunes(ultimo), 'day');

  const casillas: Casilla[] = [];
  for (let d = inicio; !d.isAfter(fin, 'day'); d = d.add(1, 'day')) {
    const i = indiceLunes(d);
    casillas.push({
      clave: d.format(CLAVE),
      dia: d.date(),
      delMes: d.month() === ancla.month() && d.year() === ancla.year(),
      esHoy: d.format(CLAVE) === claveHoy,
      finDeSemana: i >= 5,
    });
  }
  return casillas;
}

/** Cuántos días abarca un evento. Tope de cordura por si un dato viene mal. */
const MAX_DIAS_EVENTO = 60;

/**
 * Eventos indexados por día del plantel.
 *
 * Un evento de varios días aparece en cada uno de los días que ocupa, no solo
 * en el de arranque: una semana de exámenes marcada del lunes al viernes tiene
 * que verse el miércoles, que es cuando alguien la va a buscar.
 *
 * Se recorre por claves «YYYY-MM-DD» y no por instantes: sumar un día a un
 * instante son 86 400 000 ms, y el día en que el horario de verano de la
 * frontera norte entra o sale tiene 23 o 25 horas. `correrDias` cuenta en el
 * calendario, que es lo que aquí significa «el día siguiente».
 */
export function porDia(
  eventos: readonly EventoCalendarioConCurso[],
): Map<string, EventoCalendarioConCurso[]> {
  const mapa = new Map<string, EventoCalendarioConCurso[]>();

  for (const ev of eventos) {
    const inicia = fechaEscolarDeHoy(new Date(ev.inicia));
    const termina = fechaEscolarDeHoy(new Date(ev.termina));
    // Un `termina` anterior a `inicia` es dato corrupto, no un evento de cero
    // días: se pinta al menos en el día en que empieza.
    const ultimo = termina < inicia ? inicia : termina;

    let clave = inicia;
    for (let n = 0; clave <= ultimo && n < MAX_DIAS_EVENTO; n++, clave = correrDias(clave, 1)) {
      const lista = mapa.get(clave);
      if (lista) lista.push(ev);
      else mapa.set(clave, [ev]);
    }
  }

  // Dentro de un día, por hora de inicio: es como se lee una agenda.
  for (const lista of mapa.values()) {
    lista.sort((a, b) => a.inicia.localeCompare(b.inicia));
  }
  return mapa;
}

/**
 * El rango que hay que pedirle al API para llenar la cuadrícula.
 *
 * Con holgura de un día por cada lado porque `GET /calendario` filtra por
 * `inicia` y en horario local un evento del último día puede tener el `inicia`
 * del siguiente en UTC.
 */
export function rangoDeLaRejilla(ancla: Dayjs): { desde: string; hasta: string } {
  const casillas = rejillaDeMes(ancla);
  const primera = casillas[0]!;
  const ultima = casillas[casillas.length - 1]!;
  return {
    desde: dayjs(primera.clave).startOf('day').subtract(1, 'day').toISOString(),
    hasta: dayjs(ultima.clave).endOf('day').add(1, 'day').toISOString(),
  };
}

/*
 * Los cuatro formatos que la pantalla escribe. Salen de `lib/reloj.ts`, que
 * los fija en la zona del plantel; aquí estaban en `Intl.DateTimeFormat` sin
 * `timeZone`, o sea con la del navegador, que en un calendario significa una
 * junta pintada en la casilla equivocada.
 *
 * Y van en 12 h, como todo el panel menos la bitácora. El argumento que había
 * escrito a favor de las 24 —«una junta a las 6:00 se lee por la mañana y es
 * por la tarde»— es correcto y por eso NO se resuelve quitando el meridiano,
 * sino escribiéndolo: «6:00 p.m.» no se puede leer mal, y «18:00» es lo que un
 * papá tiene que traducir.
 */
export const hora = horaEscolar;
export const fechaLarga = fechaLargaEscolar;
/**
 * «noviembre de 2026» del mes del ancla.
 *
 * Se pasa la fecha suelta («2026-11-01») y no `d.toDate()`: el ancla es la
 * medianoche del día 1 en la zona del navegador, y leída desde el plantel esa
 * medianoche puede ser todavía el 31 del mes anterior. Pasaba en cualquier
 * equipo en UTC —un servidor, un portátil configurado en inglés—: la rejilla
 * enseñaba noviembre con «octubre de 2026» en la cabecera.
 */
export const mesYAnio = (d: Dayjs) => mesYAnioEscolar(d.startOf('month').format(CLAVE));

/** Primera letra en mayúscula, el resto como lo escribe `Intl`: «Noviembre de 2026», no «Noviembre De 2026». */
export function conMayuscula(texto: string): string {
  return texto ? texto.charAt(0).toLocaleUpperCase('es-MX') + texto.slice(1) : texto;
}

/** El ancla de arranque: el mes de HOY EN EL PLANTEL, no el del reloj del navegador. */
export function anclaDeHoy(claveHoy: string = fechaEscolarDeHoy()): Dayjs {
  return dayjs(claveHoy).startOf('month');
}

/** Las siete claves (lunes a domingo) de la semana que contiene `clave`. */
export function semanaDe(clave: string, claveHoy: string = fechaEscolarDeHoy()): Casilla[] {
  const d = dayjs(clave);
  const lunes = d.subtract(indiceLunes(d), 'day');
  return Array.from({ length: 7 }, (_, i) => {
    const x = lunes.add(i, 'day');
    return {
      clave: x.format(CLAVE),
      dia: x.date(),
      delMes: true,
      esHoy: x.format(CLAVE) === claveHoy,
      finDeSemana: i >= 5,
    };
  });
}

/** Rango para pedir al API una semana, con la misma holgura que la rejilla del mes. */
export function rangoDeLaSemana(clave: string): { desde: string; hasta: string } {
  const dias = semanaDe(clave);
  return {
    desde: dayjs(dias[0]!.clave).startOf('day').subtract(1, 'day').toISOString(),
    hasta: dayjs(dias[6]!.clave).endOf('day').add(1, 'day').toISOString(),
  };
}

/** «23 – 29 de noviembre de 2026», o cruzando de mes «30 nov – 6 dic 2026». */
export function tituloDeSemana(clave: string): string {
  const dias = semanaDe(clave);
  const a = dias[0]!.clave;
  const b = dias[6]!.clave;
  if (a.slice(0, 7) === b.slice(0, 7)) {
    return `${Number(a.slice(8))} – ${diaYMes(b)} de ${b.slice(0, 4)}`;
  }
  return `${diaYMes(a)} – ${diaYMes(b)} de ${b.slice(0, 4)}`;
}

/* ── Exportar a .ics ─────────────────────────────────────────────────────── */

function icsFecha(iso: string): string {
  // 2026-11-23T15:00:00.000Z → 20261123T150000Z
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsTexto(t: string): string {
  return t.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
}

/**
 * Los eventos en formato iCalendar (RFC 5545), para que dirección o una
 * familia los mande a Google Calendar o al calendario del teléfono.
 *
 * Solo título, horario y materia: un evento no lleva datos de alumnos.
 * Las horas viajan en UTC (`Z`), así que cada calendario las pinta en su zona
 * sin que aquí haya que adivinar nada.
 */
export function aIcs(
  eventos: readonly EventoCalendarioConCurso[],
  ahora: Date = new Date(),
  plantel = 'Acceso a Escuelas',
): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Acceso a Escuelas//Calendario escolar//ES',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsTexto(plantel)}`,
  ];
  for (const ev of eventos) {
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@acceso-escuelas`,
      `DTSTAMP:${icsFecha(ahora.toISOString())}`,
      `DTSTART:${icsFecha(ev.inicia)}`,
      `DTEND:${icsFecha(ev.termina)}`,
      `SUMMARY:${icsTexto(ev.titulo)}`,
      `DESCRIPTION:${icsTexto(ev.curso?.nombre ?? 'Todo el plantel')}`,
      'END:VEVENT',
    );
  }
  lineas.push('END:VCALENDAR');
  return lineas.join('\r\n') + '\r\n';
}

/**
 * `9:00–10:30 a.m.`, o el día en que termina si el evento cruza la medianoche.
 *
 * El rango va por `Intl.formatRange` y no pegando dos horas con un guion: ICU
 * quita el meridiano repetido cuando de verdad es el mismo, así que la franja
 * de una junta cabe en una casilla de calendario en un teléfono. Con dos
 * `hora()` concatenadas saldría «9:00 a.m. – 10:30 a.m.», que es justo lo que
 * hacía pensar que las 24 h eran la única salida.
 */
export function franja(ev: EventoCalendarioConCurso): string {
  const diaInicio = fechaEscolarDeHoy(new Date(ev.inicia));
  const diaFin = fechaEscolarDeHoy(new Date(ev.termina));
  // `dayjs.format` escribe los meses en inglés mientras no se cargue su
  // locale, y cargarlo es global: afectaría a las pantallas de los demás.
  if (diaInicio !== diaFin) return `${hora(ev.inicia)} · hasta el ${diaYMes(diaFin)}`;
  return rangoDeHoras(ev.inicia, ev.termina);
}

/** «HH:mm» de un instante, en la hora del plantel. Para precargar el formulario de edición. */
export function hhmmDe(iso: string): string {
  const m = minutosDelDia(iso);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
