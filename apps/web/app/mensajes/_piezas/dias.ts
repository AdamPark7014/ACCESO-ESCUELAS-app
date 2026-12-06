/**
 * Los días de una conversación: agrupar las burbujas por día y decir «Hoy», «Ayer» o la fecha.
 *
 * Todo en el día del colegio (`lib/reloj.ts`, hora de México): un mensaje de las 19:00 del viernes ya es sábado en
 * UTC, y no debe caer bajo «Sábado». La clave de un día es `AAAA-MM-DD`, la misma que `claveDeDia` del dominio.
 */

import { claveDeDia } from '@escuela/dominio';
import { correrDias, fechaCorta, fechaEscolarDeHoy, hora } from '../../../lib/reloj';

export interface ConFecha {
  creadoEn: string;
}

export interface GrupoDeDia<T extends ConFecha> {
  /** `AAAA-MM-DD` en el día del colegio. */
  clave: string;
  mensajes: T[];
}

/**
 * Parte una lista cronológica en bloques de un mismo día. Solo junta los vecinos: la lista ya viene ordenada y un
 * mensaje fuera de orden abriría su propio bloque en vez de esconderse en uno lejano.
 */
export function agruparPorDia<T extends ConFecha>(mensajes: readonly T[]): Array<GrupoDeDia<T>> {
  const grupos: Array<GrupoDeDia<T>> = [];
  for (const m of mensajes) {
    const clave = claveDeDia(m.creadoEn);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.clave === clave) ultimo.mensajes.push(m);
    else grupos.push({ clave, mensajes: [m] });
  }
  return grupos;
}

const DIA_DE_LA_SEMANA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', timeZone: 'UTC' });
const DIA_Y_MES = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' });

const mayuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** Mediodía UTC de una clave `AAAA-MM-DD`: a esa hora ninguna zona del país cambia de día. */
const mediodia = (clave: string) => new Date(`${clave}T12:00:00Z`);

/** Días que hay de `clave` a hoy (0 = hoy, 1 = ayer…). Negativo si es del futuro. */
function diasAtras(clave: string, ahora: Date): number {
  const hoy = fechaEscolarDeHoy(ahora);
  return Math.round((mediodia(hoy).getTime() - mediodia(clave).getTime()) / 86_400_000);
}

/**
 * El separador de un día: «Hoy», «Ayer», «Lunes» (esta semana) o «5 de octubre» / «5 de octubre de 2025».
 * Un día del futuro (el reloj del teléfono adelantado) se lee como hoy: un separador «Mañana» no tiene sentido en
 * un chat.
 */
export function etiquetaDeDia(clave: string, ahora: Date = new Date()): string {
  const atras = diasAtras(clave, ahora);
  if (atras <= 0) return 'Hoy';
  if (atras === 1) return 'Ayer';
  if (atras < 7) return mayuscula(DIA_DE_LA_SEMANA.format(mediodia(clave)));
  const mismoAno = clave.slice(0, 4) === fechaEscolarDeHoy(ahora).slice(0, 4);
  const texto = DIA_Y_MES.format(mediodia(clave));
  return mismoAno ? texto : `${texto} de ${clave.slice(0, 4)}`;
}

/**
 * La marca de tiempo de una fila de la lista de conversaciones, como en WhatsApp: la hora si es de hoy, «Ayer», el
 * día de la semana si es de esta semana, y la fecha si es más vieja.
 */
export function marcaDeLista(iso: string, ahora: Date = new Date()): string {
  const clave = claveDeDia(iso);
  const atras = diasAtras(clave, ahora);
  if (atras <= 0) return hora(iso);
  if (atras === 1) return 'Ayer';
  if (atras < 7) return mayuscula(DIA_DE_LA_SEMANA.format(mediodia(clave)));
  return fechaCorta(iso);
}

/** ¿Es `clave` el día de ayer, visto desde `ahora`? (Para pruebas y para quien necesite la clave de ayer.) */
export const claveDeAyer = (ahora: Date = new Date()): string => correrDias(fechaEscolarDeHoy(ahora), -1);

/** La hora de una burbuja: «3:45 p. m.». */
export const horaDeBurbuja = (iso: string): string => hora(iso);
