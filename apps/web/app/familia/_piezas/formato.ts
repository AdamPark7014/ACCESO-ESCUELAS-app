/**
 * Fechas, horas y dinero como los lee una mamá en el teléfono.
 *
 * ── Por qué esto no usa `toLocaleString()` a secas ──
 *
 * El portal anterior pintaba `new Date(n.creadoEn).toLocaleString('es-MX')`,
 * que da «4/9/2026, 7:45:12» — con segundos, con el año, y **en la zona del
 * teléfono**. Lo segundo es el problema de verdad: la API calcula el día
 * escolar en la zona del colegio (`ZONA_ESCOLAR`, `dominio/zona-escolar.ts`),
 * así que un papá que abre la app desde otro huso vería una hora de entrada
 * que no coincide con la que le dijo la escuela, o directamente el día
 * equivocado en `?fecha=`.
 *
 * Aquí todo se formatea explícitamente en la zona del plantel.
 *
 * PENDIENTE: la zona está fijada porque la API no la publica en ninguna ruta
 * (vive en la variable de entorno `ZONA_ESCOLAR` del servidor). Cuando la
 * exponga —en `/tenants/:id/marca` sería el sitio— esta constante se sustituye
 * por el valor del colegio y un plantel de Tijuana deja de ver la hora de CDMX.
 */

export const ZONA_ESCOLAR = 'America/Mexico_City';

/**
 * Hora en la que el colegio cierra la entrada. Después de esto el alumno
 * pasa igual, pero cuenta como retardo (`dominio/acceso.ts`,
 * `clasificarEntrada`).
 *
 * PENDIENTE: el dominio ya tiene el tipo `JornadaEscolar` con
 * `entradaDesde`/`entradaHasta`, pero **ningún servicio lo alimenta todavía**
 * y la respuesta de `/asistencia` no trae la clasificación del paso. Así que
 * el retardo se calcula aquí, con el mismo límite que la guía de estilo usa
 * en sus ejemplos («entradas después de las 08:00»). Por eso la pantalla
 * SIEMPRE escribe el criterio al lado del retardo: si el colegio cierra a las
 * 8:30, el papá ve de dónde salió el número y puede reclamarlo. Un retardo
 * tiene consecuencias para la familia; no se afirma sin decir con qué regla.
 */
export const MINUTO_LIMITE_ENTRADA = 8 * 60;
export const HORA_LIMITE_ENTRADA = '8:00';

/** «2026-09-04» del día escolar de hoy. Es el formato que espera `?fecha=`. */
export function fechaEscolarDeHoy(ahora: Date = new Date()): string {
  // `en-CA` da ISO corto sin tener que recomponer partes a mano.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_ESCOLAR,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

/** «jueves 4 de septiembre». Sin año: el papá sabe en qué año vive. */
export function fechaLarga(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_ESCOLAR,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(ahora);
}

/** «7:45 a.m.» — la hora del colegio, con am/pm porque es como se habla aquí. */
export function hora(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_ESCOLAR,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

/** Minutos desde la medianoche del colegio. Para comparar contra la jornada. */
export function minutosDelDia(iso: string): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA_ESCOLAR,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  const [h, m] = partes.split(':');
  return Number(h) * 60 + Number(m);
}

/** true en sábado o domingo, en la zona del colegio. */
export function esFinDeSemana(ahora: Date = new Date()): boolean {
  const dia = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_ESCOLAR,
    weekday: 'short',
  }).format(ahora);
  return dia === 'Sat' || dia === 'Sun';
}

/**
 * Distancia en palabras: «hace 10 minutos», «ayer», «el 28 de agosto».
 * Para los avisos, donde lo que importa es si es de ahora o de la semana
 * pasada, no la hora exacta.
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
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_ESCOLAR,
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));
}

/**
 * Cuánto falta para una fecha futura: «vence hoy», «vence mañana»,
 * «vence el martes». Para las tareas.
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
    const nombre = new Intl.DateTimeFormat('es-MX', {
      timeZone: ZONA_ESCOLAR,
      weekday: 'long',
    }).format(new Date(iso));
    return `vence el ${nombre}`;
  }
  if (dias < 0) return 'ya venció';
  return `vence el ${new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_ESCOLAR,
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso))}`;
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
