/**
 * Horas y fechas del día escolar, para la pantalla de asistencia.
 *
 * ── Por qué no se usa `toLocaleTimeString()` a secas ──
 *
 * Es lo que hacía la pantalla anterior, y da la hora del NAVEGADOR. La API
 * calcula la ventana del día en la zona del plantel
 * (`escuela/dominio/zona-escolar.ts`), así que si el director abre el panel
 * desde otro huso —o desde un portátil con la zona mal puesta— vería marcajes
 * de un día formateados con las horas de otro. En una pantalla donde la hora
 * decide si un niño llegó tarde, eso no es un detalle.
 *
 * PENDIENTE (compartido con `app/familia/_piezas/formato.ts`, que tiene la
 * misma constante por el mismo motivo): la zona está fijada porque la API no
 * la publica en ninguna ruta —vive en la variable `ZONA_ESCOLAR` del
 * servidor—. Cuando se exponga, esto se sustituye por el valor del colegio y
 * un plantel de Tijuana deja de ver la hora de CDMX. Estas dos copias son
 * candidatas evidentes a subir a `lib/` en la tanda de coherencia; hoy no se
 * comparten porque cada pantalla tiene dueño distinto y un archivo compartido
 * a medio escribir es peor que dos copias con la misma nota.
 */

export const ZONA_ESCOLAR = 'America/Mexico_City';

/**
 * Hora límite de entrada por omisión. Después de esto el alumno pasa igual,
 * pero cuenta como retardo.
 *
 * No sale del sistema: sale de aquí. El dominio tiene `JornadaEscolar` con
 * `entradaDesde` / `entradaHasta` y `clasificarEntrada` sabe usarla, pero
 * **ningún servicio la alimenta** y `/asistencia` no devuelve la
 * clasificación del paso. Así que 08:00 es el mismo valor de ejemplo que usa
 * la guía de estilo, es editable en pantalla, y la pantalla lo dice cada vez
 * que enseña un retardo. Un retardo tiene consecuencias para una familia; no
 * se afirma sin decir con qué regla se calculó.
 */
export const LIMITE_ENTRADA_POR_OMISION = '08:00';

const cache = new Map<string, Intl.DateTimeFormat>();

function formato(clave: string, opciones: Intl.DateTimeFormatOptions, locale = 'es-MX') {
  let f = cache.get(clave);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: ZONA_ESCOLAR, ...opciones });
    cache.set(clave, f);
  }
  return f;
}

/** «2026-09-04» del día escolar de hoy. Es el formato que espera `?fecha=`. */
export function fechaEscolarDeHoy(ahora: Date = new Date()): string {
  // `en-CA` da ISO corto sin recomponer partes a mano.
  return formato('iso', { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA').format(
    ahora,
  );
}

/** «viernes 4 de septiembre de 2026». Con año: aquí sí se consultan días viejos. */
export function fechaLarga(fechaIso: string): string {
  return formato('larga', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    // Mediodía UTC: la fecha suelta no lleva hora y con las 00:00 la zona
    // la empujaría al día anterior.
    timeZone: 'UTC',
  }).format(new Date(`${fechaIso}T12:00:00Z`));
}

/** «7:45 a.m.» — la hora del colegio, con am/pm porque es como se habla aquí. */
export function hora(iso: string): string {
  return formato('hora', { hour: 'numeric', minute: '2-digit', hour12: true }).format(
    new Date(iso),
  );
}

/** Minutos desde la medianoche del colegio. Para comparar contra la jornada. */
export function minutosDelDia(iso: string): number {
  const [h, m] = formato('hhmm', { hour: '2-digit', minute: '2-digit', hour12: false }, 'en-GB')
    .format(new Date(iso))
    .split(':');
  return Number(h) * 60 + Number(m);
}

/** «08:15» → 495. `null` si el campo de hora viene vacío o con basura. */
export function minutosDeHhMm(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** «08:00» a «8:00 a.m.», para escribir el criterio del retardo en cristiano. */
export function hhmmLegible(hhmm: string): string {
  const minutos = minutosDeHhMm(hhmm);
  if (minutos === null) return hhmm;
  const base = new Date(Date.UTC(2000, 0, 1, Math.floor(minutos / 60), minutos % 60));
  return formato(
    'hhmm-legible',
    { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' },
  ).format(base);
}

/**
 * Sábado o domingo. Se mira a mediodía UTC para que la zona no mueva el día:
 * `new Date('2026-08-29')` es medianoche UTC, que en México es todavía el 28.
 */
export function esFinDeSemana(fechaIso: string): boolean {
  const dia = new Date(`${fechaIso}T12:00:00Z`).getUTCDay();
  return dia === 0 || dia === 6;
}

/** Días de diferencia con hoy. Negativo = pasado, positivo = futuro. */
export function diasDesdeHoy(fechaIso: string, ahora: Date = new Date()): number {
  const hoy = Date.parse(`${fechaEscolarDeHoy(ahora)}T12:00:00Z`);
  return Math.round((Date.parse(`${fechaIso}T12:00:00Z`) - hoy) / 86_400_000);
}

/** Suma (o resta) días a una fecha «YYYY-MM-DD» sin salirse del calendario. */
export function correrDias(fechaIso: string, dias: number): string {
  return new Date(Date.parse(`${fechaIso}T12:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** 418 → «6 h 58 min». Para la columna de permanencia. */
export function duracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
