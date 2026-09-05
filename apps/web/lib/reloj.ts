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
 * Hora límite de entrada por omisión — **ya solo la usa el portal del papá, y
 * en cuanto la lea de la API tiene que desaparecer de aquí.**
 *
 * ── Lo que decía esta nota y ya no es verdad (W1-JORNADA) ──
 *
 * Decía que el retardo no salía del sistema, que ningún servicio alimentaba
 * `JornadaEscolar` y que `/asistencia` no devolvía la clasificación del paso.
 * Las tres cosas cambiaron: `GET /tenants/:id/jornada` publica la jornada de
 * los cuatro niveles, cada marcaje viaja con su `clasificacion` congelada por
 * el motor, y `/asistencia` **dejó de calcular el retardo en el navegador**.
 *
 * ── Por qué la constante sigue existiendo ──
 *
 * Porque `app/familia` todavía compara contra ella (`MINUTO_LIMITE_ENTRADA` en
 * `_piezas/dia-escolar.ts`, `HORA_LIMITE_ENTRADA` en `tarjeta-hijo.tsx`) y
 * borrarla rompería el portal. Ojo con lo que eso significa mientras dure: son
 * **las 8:00 para los cuatro niveles**, y la jornada real no es esa. Un niño de
 * preescolar que entra a las 8:20 llega puntual (su límite son las 8:45) y el
 * portal le dice retardo a su mamá; uno de secundaria que entra a las 7:30 sí
 * llega tarde (su límite son las 7:15) y el portal lo da por puntual. La
 * corrección es la misma que se hizo en asistencia: leer `clasificacion`.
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

/* ═══════════════════════════════════════════════════════════════════════════
   LO QUE FALTABA PARA LAS OTRAS NUEVE PANTALLAS

   Aula, bitácora, boletas, calendario, privacidad, usuarios y visitas se
   escribieron con un `Intl.DateTimeFormat` propio cada una —nueve copias, siete
   con fecha— y **ninguna fijaba `timeZone`**. Es decir: formateaban con la zona
   del navegador. En un plantel de Puebla con un portátil en hora de Madrid,
   «entró a las 7:45» se leía «entró a las 15:45». El dato central del producto
   es a qué hora entró un niño; eso no puede depender de la máquina que mira.

   Aquí abajo están los formatos que usaban, ya con la zona del plantel. Nada
   de lo de arriba se tocó: `hora`, `fechaLarga`, `esFinDeSemana` y compañía
   siguen exactamente igual porque asistencia y familia las consumen.

   ── La regla de las 12 y las 24 horas ──

   **12 h con a.m./p.m. en todo lo que lee una persona sobre un momento.** Es
   como se habla en México: «llegó a las 7:45 de la mañana».

   **24 h solo en la bitácora** (`selloDeTiempo`), que es un registro de
   auditoría: la marca de tiempo tiene que ser exacta, compacta, ordenable a
   ojo y sin ambigüedad, y va con segundos porque dos accesos pueden caer en el
   mismo minuto.
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Las dos formas de nombrar un día, resueltas de una vez.
 *
 * `fechaLarga()` (arriba) decide con `typeof cuando === 'string'`: cualquier
 * string es fecha suelta. Eso vale para sus dos llamadores, que siempre le
 * pasan «YYYY-MM-DD», pero revienta con un ISO completo — `'…T21:40Z'` más
 * `'T12:00:00Z'` es `Invalid Date`. Las pantallas de aquí mezclan las dos
 * cosas: privacidad tiene fechas sueltas de vencimiento y usuarios tiene
 * instantes de último acceso.
 *
 * Así que aquí el criterio es la forma del dato y no su tipo: exactamente diez
 * caracteres «YYYY-MM-DD» es una fecha suelta y se ancla a mediodía UTC; todo
 * lo demás es un instante y se mira desde la zona del plantel. Para un
 * «YYYY-MM-DD» el resultado es idéntico al de `fechaLarga()`, así que las dos
 * reglas no se contradicen: esta cubre además el caso que la otra no admite.
 */
function esFechaSuelta(cuando: string | Date): cuando is string {
  return typeof cuando === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cuando);
}

/** El motor de las cuatro funciones de fecha de abajo. Aplica la regla y cachea. */
function escribirDia(
  clave: string,
  opciones: Intl.DateTimeFormatOptions,
  cuando: string | Date,
): string {
  if (esFechaSuelta(cuando)) {
    // Anclada en UTC y leída en UTC, por el mismo motivo que `fechaLarga`: no
    // depender del valor del ancla.
    return formato(`${clave}-utc`, { ...opciones, timeZone: 'UTC' }).format(medioDiaDe(cuando));
  }
  return formato(clave, opciones).format(typeof cuando === 'string' ? new Date(cuando) : cuando);
}

/* ── Fechas sin hora ──────────────────────────────────────────────────────── */

/**
 * «4 sep 2026». La fecha compacta, para tablas y etiquetas.
 *
 * Siempre con año, y no es relleno: privacidad imprime plazos legales y
 * usuarios accesos de hace meses. «4 sep» no dice de qué ciclo escolar es.
 */
export function fechaCorta(cuando: string | Date): string {
  return escribirDia('corta', { day: 'numeric', month: 'short', year: 'numeric' }, cuando);
}

/** «4 de septiembre de 2026». Para un documento que se imprime, como la boleta. */
export function fechaMedia(cuando: string | Date): string {
  return escribirDia('media', { day: 'numeric', month: 'long', year: 'numeric' }, cuando);
}

/** «septiembre de 2026». La cabecera del calendario. */
export function mesYAnio(cuando: string | Date): string {
  return escribirDia('mes-y-anio', { month: 'long', year: 'numeric' }, cuando);
}

/** «4 de septiembre». Cuando el año ya se dijo o no aporta nada. */
export function diaYMes(cuando: string | Date): string {
  return escribirDia('dia-y-mes', { day: 'numeric', month: 'long' }, cuando);
}

/* ── Momentos, en 12 h ────────────────────────────────────────────────────── */

/**
 * «4 sep 2026, 3:40 p.m.» — un instante completo, tal como lo lee una persona.
 *
 * Un momento sin hora no es un momento, así que esto solo acepta instantes: no
 * hay rama de fecha suelta.
 */
export function fechaYHora(iso: string | Date): string {
  return formato('fecha-y-hora', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(typeof iso === 'string' ? new Date(iso) : iso);
}

/**
 * «9:00–10:30 a.m.», «10:30 a.m. – 3:40 p.m.» — una franja del calendario.
 *
 * Va por `formatRange` y no concatenando dos `hora()`, que es lo que evita el
 * «9:00 a.m. – 10:30 a.m.» del que se quejaba el argumento a favor de las 24 h:
 * ICU quita el meridiano repetido solo cuando de verdad es el mismo, y así la
 * franja de una junta cabe en una casilla de calendario a 375 px. Cuando el
 * principio y el fin coinciden devuelve una sola hora, que es lo correcto.
 */
export function rangoDeHoras(desde: string | Date, hasta: string | Date): string {
  const f = formato('hora-12', { hour: 'numeric', minute: '2-digit', hour12: true });
  return f.formatRange(
    typeof desde === 'string' ? new Date(desde) : desde,
    typeof hasta === 'string' ? new Date(hasta) : hasta,
  );
}

/* ── La bitácora: 24 h, con segundos ──────────────────────────────────────── */

/**
 * «4 sep 2026, 15:40:12» — la marca de tiempo de un registro de auditoría.
 *
 * La única excepción a las 12 h de todo el panel, y por tres motivos concretos:
 * ordena a ojo, no hay «12:05 a.m.» que alguien lea como mediodía, y dos pasos
 * por la misma puerta pueden caer en el mismo minuto —de ahí los segundos—.
 * Con año, porque esta pantalla filtra por rangos de fecha arbitrarios.
 */
export function selloDeTiempo(iso: string | Date): string {
  return formato('sello', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(typeof iso === 'string' ? new Date(iso) : iso);
}

/** «viernes, 4 de septiembre de 2026, 15:40:12». El mismo sello, en la ficha. */
export function selloDeTiempoLargo(iso: string | Date): string {
  return formato('sello-largo', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(typeof iso === 'string' ? new Date(iso) : iso);
}

/* ── Mandarle un día entero al servidor ───────────────────────────────────── */

/**
 * El desfase del plantel en una fecha dada: «-06:00», o «-05:00» en el horario
 * de verano de la frontera norte.
 *
 * No es `getTimezoneOffset()`. Ese devuelve el desfase de **quien mira**, y con
 * él un director conectado desde fuera de México filtra la bitácora por un día
 * que no es el suyo. `timeZoneName: 'longOffset'` da «GMT-06:00» para la zona
 * que se le pida, con el horario de verano ya resuelto por ICU.
 */
export function desfaseEscolar(fechaIso: string): string {
  const texto = formato('desfase', { timeZoneName: 'longOffset' }, 'en-US').format(
    medioDiaDe(fechaIso),
  );
  return /GMT([+-]\d{2}:\d{2})/.exec(texto)?.[1] ?? '+00:00';
}

/**
 * «2026-09-04» + extremo → «2026-09-04T00:00:00-06:00» / «…T23:59:59-06:00».
 *
 * Para los filtros por rango de fecha: el DTO exige ISO 8601 y el servidor
 * compara contra un instante. Mandar la fecha pelada la interpretaría como
 * medianoche UTC y en México eso recorta seis horas del día que el usuario
 * acaba de elegir.
 */
export function limiteDelDiaEscolar(fechaIso: string, extremo: 'inicio' | 'fin'): string {
  const reloj = extremo === 'inicio' ? '00:00:00' : '23:59:59';
  return `${fechaIso}T${reloj}${desfaseEscolar(fechaIso)}`;
}

/**
 * «2026-09-04» + «09:00» → «2026-09-04T09:00:00-06:00».
 *
 * Para dar de alta algo a una hora concreta. Quien escribe «09:00» en el panel
 * del colegio quiere decir las nueve **del colegio**, no las nueve de su
 * portátil: `new Date('2026-09-04T09:00')` y `dayjs('2026-09-04T09:00')` las
 * interpretan en la zona del navegador, y desde Madrid eso crea la junta a la
 * una de la madrugada del plantel.
 *
 * Se devuelve con desfase explícito y no en «Z» a propósito: el servidor lo
 * guarda como el mismo instante de las dos formas, pero así el valor que viaja
 * se puede leer en un log y decir a qué hora del colegio corresponde.
 */
export function instanteEscolar(fechaIso: string, hhmm: string): string {
  const minutos = minutosDeHhMm(hhmm);
  const h = minutos === null ? hhmm : `${dosCifras(Math.floor(minutos / 60))}:${dosCifras(minutos % 60)}`;
  return `${fechaIso}T${h}:00${desfaseEscolar(fechaIso)}`;
}

function dosCifras(n: number): string {
  return String(n).padStart(2, '0');
}
