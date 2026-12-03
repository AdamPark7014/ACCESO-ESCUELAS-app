/**
 * Cómo se escriben las cosas en pantalla: dinero, nombres y tiempo en palabras.
 *
 * La otra mitad de la unión que explica `lib/reloj.ts`. Ahí quedó lo que
 * CALCULA con fechas; aquí lo que decide cómo se LEE. La frontera es útil de
 * verdad: `minutosDelDia()` tiene una respuesta correcta y `haceCuanto()` tiene
 * una respuesta legible, y son criterios distintos.
 *
 * Todo lo que dependa de la zona horaria pasa por `reloj.ts`. Aquí no se vuelve
 * a escribir `timeZone` ni una sola vez.
 */

import { ZONA_ESCOLAR, fechaEscolarDeHoy } from './reloj';

const cache = new Map<string, Intl.DateTimeFormat>();

function formato(clave: string, opciones: Intl.DateTimeFormatOptions, locale = 'es-MX') {
  let f = cache.get(clave);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: ZONA_ESCOLAR, ...opciones });
    cache.set(clave, f);
  }
  return f;
}

/**
 * Distancia en palabras: «hace 10 minutos», «ayer», «el 28 de agosto».
 *
 * Para los avisos, donde lo que importa es si es de ahora o de la semana
 * pasada, no la hora exacta. Un papá que ve «4/9/2026, 7:45:12» tiene que
 * restar mentalmente; «hace 10 min» ya es la respuesta.
 */
export function haceCuanto(iso: string, ahora: Date = new Date()): string {
  const minutos = Math.round((ahora.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutos < 1) return 'ahora mismo';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  return formato('dia-mes', { day: 'numeric', month: 'long' }).format(new Date(iso));
}

/**
 * Cuánto falta para una fecha futura: «vence hoy», «vence mañana»,
 * «vence el martes». Para las tareas.
 *
 * El «hoy» sale de `fechaEscolarDeHoy()`, no de comparar milisegundos: una
 * tarea que vence esta noche y se mira a las once de la mañana tiene que decir
 * «vence hoy», no «en 12 horas».
 */
export function cuandoVence(iso: string, ahora: Date = new Date()): string {
  const hoy = fechaEscolarDeHoy(ahora);
  const dia = fechaEscolarDeHoy(new Date(iso));
  if (dia === hoy) return 'vence hoy';

  const dias = Math.round(
    (Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000,
  );
  if (dias === 1) return 'vence mañana';
  if (dias > 1 && dias <= 6) {
    return `vence el ${formato('dia-semana', { weekday: 'long' }).format(new Date(iso))}`;
  }
  if (dias < 0) return 'ya venció';
  return `vence el ${formato('dia-mes', { day: 'numeric', month: 'long' }).format(new Date(iso))}`;
}

/**
 * Centavos a pesos. La API mueve dinero en enteros a propósito (nada de
 * flotantes para importes), así que la división vive en un solo sitio.
 */
export function pesos(centavos: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  }).format(centavos / 100);
}

/** «PRIMARIA» → «Primaria». En pantalla no se grita. */
export function nivelLegible(nivel: string): string {
  return nivel.charAt(0) + nivel.slice(1).toLowerCase();
}

/* ── Cifras que no son dinero ─────────────────────────────────────────────── */

/**
 * «1,204». Conteos con separador de miles.
 *
 * Había una copia de esta línea en seis pantallas —acceso, asistencia, aula,
 * boletas, cobranza y la de inicio—, y dos de ellas construían el
 * `Intl.NumberFormat` **dentro del render**, o sea uno nuevo por repintado.
 * Es la misma razón por la que `reloj.ts` memoriza sus formateadores.
 */
const NUMERO = new Intl.NumberFormat('es-MX');

export const numero = (n: number): string => NUMERO.format(n);

/**
 * «73 %». Sin decimales y con espacio antes del signo, que es lo que manda la
 * ortografía del español y lo que ya hacía cobranza.
 *
 * Recibe la fracción de 0 a 1, no el porcentaje ya multiplicado: así el
 * llamador no puede equivocarse de escala. El medio punto porcentual no cambia
 * ninguna decisión de cobranza ni de asistencia.
 */
export const porcentaje = (fraccion: number): string => `${Math.round(fraccion * 100)} %`;

/** «2.4 MB», «850 KB». Para tamaños de archivo. */
export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
