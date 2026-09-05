/**
 * El reloj del colegio. Única fuente de verdad para fechas y horas del panel.
 *
 * ── De dónde sale este archivo ──
 *
 * De dos. `app/asistencia/_piezas/reloj.ts` y `app/familia/_piezas/formato.ts`
 * se escribieron por separado, cada uno con su copia de `ZONA_ESCOLAR`,
 * `fechaEscolarDeHoy`, `hora` y `minutosDelDia`, y con dos funciones que se
 * llamaban igual y hacían cosas distintas (`fechaLarga`, `esFinDeSemana`). Los
 * dos archivos llevaban además una nota diciendo que había que unirlos. Esto es
 * la unión; ninguna de las dos pantallas perdió comportamiento.
 *
 * ── La regla que no se puede romper aquí ──
 *
 * **Nada de `new Date().getDay()`, `getHours()` ni `toISOString().slice(0,10)`
 * para saber qué día escolar es hoy.** Ese fue un fallo real de este proyecto:
 * el panel calculaba «hoy» en UTC y a partir de las 18:00 hora de México ya era
 * el día siguiente en UTC, así que la jornada entera de la mañana desaparecía
 * de la pantalla justo cuando dirección se sienta a revisarla.
 *
 * México va en UTC−6 (UTC−5 en el horario de verano de la frontera norte), así
 * que hay seis horas cada día en las que la fecha UTC y la fecha escolar no
 * coinciden. Todo lo que aquí decide un día pasa por `Intl.DateTimeFormat` con
 * `timeZone: ZONA_ESCOLAR`, que es la única forma de acertar sin escribir a
 * mano el calendario del horario de verano.
 *
 * ── Las dos formas de nombrar un día, y por qué las dos hacen falta ──
 *
 * 1. **Un instante** (`Date`, o un ISO con hora): existe en el tiempo, y para
 *    saber en qué día escolar cae hay que mirarlo desde la zona del plantel.
 * 2. **Una fecha suelta** (`'2026-09-04'`, la que viaja en `?fecha=`): no tiene
 *    hora. `new Date('2026-09-04')` la interpreta como medianoche UTC, que en
 *    México todavía es el día 3. Por eso las fechas sueltas se anclan a
 *    **mediodía UTC** antes de tocarlas: a las 12:00Z ninguna zona del país
 *    cambia de día, ni con horario de verano.
 *
 * Las funciones que aceptan `string | Date` aplican la regla que toca según lo
 * que reciben. No es azúcar: es la diferencia entre las dos definiciones.
 *
 * PENDIENTE (heredado de las dos copias): la zona está fijada porque la API no
 * la publica en ninguna ruta — vive en la variable `ZONA_ESCOLAR` del servidor.
 * Cuando se exponga (en `/tenants/:id/marca` sería el sitio), esto se sustituye
 * por el valor del colegio y un plantel de Tijuana deja de ver la hora de CDMX.
 */

export const ZONA_ESCOLAR = 'America/Mexico_City';

/**
 * Hora límite de entrada por omisión. Después de esto el alumno pasa igual,
 * pero cuenta como retardo.
 *
 * No sale del sistema: sale de aquí. El dominio tiene `JornadaEscolar` con
 * `entradaDesde` / `entradaHasta` y `clasificarEntrada` sabe usarla, pero
 * **ningún servicio la alimenta** y `/asistencia` no devuelve la clasificación
 * del paso. Así que 08:00 es el mismo valor de ejemplo que usa la guía de
 * estilo, es editable en la pantalla de asistencia, y las dos pantallas
 * escriben el criterio cada vez que enseñan un retardo. Un retardo tiene
 * consecuencias para una familia; no se afirma sin decir con qué regla se
 * calculó.
 *
 * Las tres formas del mismo dato viven juntas y las dos derivadas se calculan,
 * no se reescriben: antes de la unión eran `'08:00'` en asistencia y `8 * 60`
 * + `'8:00'` en familia, tres literales que nadie garantizaba que coincidieran.
 */
export const LIMITE_ENTRADA_POR_OMISION = '08:00';

const cache = new Map<string, Intl.DateTimeFormat>();

/**
 * Los `Intl.DateTimeFormat` se memorizan por clave.
 *
 * Construir uno cuesta del orden de cien veces más que usarlo, y la lista de
 * avisos del portal del papá formatea una fecha por fila. La copia de familia
 * construía uno nuevo en cada llamada; la de asistencia ya cacheaba. Gana la
 * que cacheaba.
 */
function formato(clave: string, opciones: Intl.DateTimeFormatOptions, locale = 'es-MX') {
  let f = cache.get(clave);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: ZONA_ESCOLAR, ...opciones });
    cache.set(clave, f);
  }
  return f;
}

/** El instante de mediodía UTC de una fecha suelta. Lee el encabezado. */
function medioDiaDe(fechaIso: string): Date {
  return new Date(`${fechaIso}T12:00:00Z`);
}

/* ── Qué día es hoy ───────────────────────────────────────────────────────── */

/**
 * «2026-09-04» del día escolar de hoy. Es el formato que espera `?fecha=`.
 *
 * `en-CA` da ISO corto sin recomponer partes a mano, y el `timeZone` de
 * `formato()` es lo que impide el fallo de las seis de la tarde.
 */
export function fechaEscolarDeHoy(ahora: Date = new Date()): string {
  return formato('iso', { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA').format(
    ahora,
  );
}

/**
 * «viernes 4 de septiembre de 2026» o «viernes 4 de septiembre».
 *
 * Acepta las dos formas de nombrar un día porque las dos pantallas preguntan
 * cosas distintas:
 *
 * - Asistencia pasa la fecha suelta del filtro (`'2026-09-04'`) y quiere el
 *   año, porque ahí sí se consultan días de hace meses.
 * - El portal del papá no pasa nada —es siempre hoy— y no quiere el año,
 *   porque un papá sabe en qué año vive.
 *
 * De ahí que `conAno` valga por omisión lo que valía en cada sitio antes de la
 * unión. Se puede forzar en cualquiera de los dos sentidos.
 */
export function fechaLarga(
  cuando: string | Date = new Date(),
  opciones: { conAno?: boolean } = {},
): string {
  const esFechaSuelta = typeof cuando === 'string';
  const conAno = opciones.conAno ?? esFechaSuelta;
  const base: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(conAno ? { year: 'numeric' as const } : {}),
  };

  if (esFechaSuelta) {
    // Fecha suelta: se ancla a mediodía y se lee EN UTC, no en la zona. Si se
    // leyera en la zona, el mediodía UTC del día 4 se vería como las 6 de la
    // mañana del día 4 — correcto — pero basta con que alguien cambie el ancla
    // para que vuelva el error. Leer en UTC lo que se ancló en UTC no depende
    // del valor del ancla.
    return formato(`larga-utc-${conAno}`, { ...base, timeZone: 'UTC' }).format(medioDiaDe(cuando));
  }
  return formato(`larga-${conAno}`, base).format(cuando);
}

/**
 * Sábado o domingo, en el calendario del colegio.
 *
 * Con una fecha suelta se mira a mediodía UTC; con un instante se pregunta el
 * día de la semana en la zona del plantel. Las dos veces por el mismo motivo:
 * un viernes a las 19:00 en México ya es sábado en UTC, y este dato decide si
 * la pantalla dice «el plantel no abre» o «hoy nadie ha pasado».
 */
export function esFinDeSemana(cuando: string | Date = new Date()): boolean {
  if (typeof cuando === 'string') {
    const dia = medioDiaDe(cuando).getUTCDay();
    return dia === 0 || dia === 6;
  }
  const dia = formato('dia-corto', { weekday: 'short' }, 'en-US').format(cuando);
  return dia === 'Sat' || dia === 'Sun';
}

/** Días de diferencia con hoy. Negativo = pasado, positivo = futuro. */
export function diasDesdeHoy(fechaIso: string, ahora: Date = new Date()): number {
  const hoy = medioDiaDe(fechaEscolarDeHoy(ahora)).getTime();
  return Math.round((medioDiaDe(fechaIso).getTime() - hoy) / 86_400_000);
}

/** Suma (o resta) días a una fecha «YYYY-MM-DD» sin salirse del calendario. */
export function correrDias(fechaIso: string, dias: number): string {
  return new Date(medioDiaDe(fechaIso).getTime() + dias * 86_400_000).toISOString().slice(0, 10);
}

/* ── Qué hora es ──────────────────────────────────────────────────────────── */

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
  return formato('hhmm-legible', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  }).format(base);
}

/** 418 → «6 h 58 min». Para la columna de permanencia. */
export function duracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/* ── El límite de entrada, en las tres formas en que se usa ───────────────── */

/** 480. Para comparar contra `minutosDelDia()`. */
export const MINUTO_LIMITE_ENTRADA = minutosDeHhMm(LIMITE_ENTRADA_POR_OMISION) ?? 8 * 60;

/** «8:00 a.m.». Para escribirlo en una frase dirigida a una familia. */
export const HORA_LIMITE_ENTRADA = hhmmLegible(LIMITE_ENTRADA_POR_OMISION);
