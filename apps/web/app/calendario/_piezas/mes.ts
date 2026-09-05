import dayjs, { type Dayjs } from 'dayjs';
import type { EventoCalendarioConCurso } from '@escuela/dominio';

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
 * 2. **El día de un evento es su día LOCAL.** Las fechas llegan como ISO con
 *    zona (`2026-09-21T00:00:00.000Z`), y ese instante es el 20 de septiembre a
 *    las 18:00 en el centro de México. Si se recortaran los diez primeros
 *    caracteres de la cadena —que es lo que apetece hacer— la junta de padres
 *    saldría un día tarde.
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
export function rejillaDeMes(ancla: Dayjs, hoy: Dayjs = dayjs()): Casilla[] {
  const primero = ancla.startOf('month');
  const ultimo = ancla.endOf('month');
  const inicio = primero.subtract(indiceLunes(primero), 'day');
  const fin = ultimo.add(6 - indiceLunes(ultimo), 'day');

  const casillas: Casilla[] = [];
  const claveHoy = hoy.format(CLAVE);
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
 * Eventos indexados por día local.
 *
 * Un evento de varios días aparece en cada uno de los días que ocupa, no solo
 * en el de arranque: una semana de exámenes marcada del lunes al viernes tiene
 * que verse el miércoles, que es cuando alguien la va a buscar.
 */
export function porDia(
  eventos: readonly EventoCalendarioConCurso[],
): Map<string, EventoCalendarioConCurso[]> {
  const mapa = new Map<string, EventoCalendarioConCurso[]>();

  for (const ev of eventos) {
    const inicia = dayjs(ev.inicia);
    const termina = dayjs(ev.termina);
    // Un `termina` anterior a `inicia` es dato corrupto, no un evento de cero
    // días: se pinta al menos en el día en que empieza.
    const ultimo = termina.isBefore(inicia) ? inicia : termina;

    let d = inicia.startOf('day');
    for (let n = 0; !d.isAfter(ultimo, 'day') && n < MAX_DIAS_EVENTO; n++, d = d.add(1, 'day')) {
      const clave = d.format(CLAVE);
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

// 24 h: una junta «a las 6:00» sin más se lee por la mañana y es por la
// tarde. El resto del panel también va en 24 h.
const HORA = new Intl.DateTimeFormat('es-MX', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const FECHA_LARGA = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const MES_Y_ANIO = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' });
const DIA_Y_MES = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long' });

export const hora = (iso: string) => HORA.format(new Date(iso));
export const fechaLarga = (clave: string) => FECHA_LARGA.format(dayjs(clave).toDate());
export const mesYAnio = (d: Dayjs) => MES_Y_ANIO.format(d.toDate());

/** `9:00 – 10:30`, o `Todo el día` cuando cubre la jornada entera. */
export function franja(ev: EventoCalendarioConCurso): string {
  const i = dayjs(ev.inicia);
  const f = dayjs(ev.termina);
  // `dayjs.format` escribe los meses en inglés mientras no se cargue su
  // locale, y cargarlo es global: afectaría a las pantallas de los demás.
  if (!i.isSame(f, 'day')) return `${hora(ev.inicia)} · hasta el ${DIA_Y_MES.format(f.toDate())}`;
  return `${hora(ev.inicia)} – ${hora(ev.termina)}`;
}
