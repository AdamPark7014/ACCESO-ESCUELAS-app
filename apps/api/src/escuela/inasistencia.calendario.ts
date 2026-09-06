/**
 * El calendario escolar mexicano del ciclo 2026-2027, calculado a partir de
 * las reglas que lo generan en vez de copiado a mano.
 *
 * Por qué importa: `DiaNoLaborable` nació vacía. Una tabla de días no
 * laborables vacía significa que el 16 de septiembre el sistema manda «su
 * hijo no llegó al colegio» a doscientas familias que están viendo el desfile.
 * Es el mismo desastre que el lector muerto, por otra puerta.
 *
 * Por qué se calcula y no se teclea: la mitad de los festivos mexicanos NO
 * son una fecha fija, son una regla — «el tercer lunes de marzo en
 * conmemoración del 21 de marzo». Teclear «2027-03-15» funciona un ciclo y
 * miente el siguiente. Aquí está la regla, y el ciclo se genera.
 *
 * Cada día lleva su ORIGEN, y eso es la parte importante de este archivo:
 *
 *  - `LEY`       — Ley Federal del Trabajo, art. 74. Es derecho positivo y no
 *                  admite discusión: la fecha o la regla están en el texto.
 *  - `NORMA_SEP` — Lineamientos del Consejo Técnico Escolar: sesión ordinaria
 *                  el último viernes de cada mes del ciclo. La regla es firme;
 *                  la SEP mueve alguna sesión suelta al publicar el calendario
 *                  del ciclo en el DOF, así que hay que confirmarlas.
 *  - `ESTIMADO`  — periodos vacacionales cuyo tamaño exacto la SEP fija ciclo
 *                  a ciclo. Se siembran porque no sembrarlos garantiza un
 *                  aviso masivo el 22 de diciembre, y se marcan como
 *                  estimados porque adivinarlos en silencio sería peor.
 *
 * Dominio puro: aritmética de calendario, sin Prisma y sin Nest.
 */

/** Espejo de `TipoDiaNoLaborable` del esquema, para no acoplar el cálculo a Prisma. */
export type TipoDiaOficial =
  | 'FESTIVO_OFICIAL'
  | 'VACACIONES'
  | 'CONSEJO_TECNICO'
  | 'SUSPENSION'
  | 'ASUETO_DEL_PLANTEL';

export type OrigenDia = 'LEY' | 'NORMA_SEP' | 'ESTIMADO';

export interface DiaOficial {
  /** «YYYY-MM-DD». */
  fecha: string;
  tipo: TipoDiaOficial;
  /** Lo que verá quien abra la tabla. Lleva la cita de dónde sale. */
  motivo: string;
  origen: OrigenDia;
}

export const CICLO_SEMBRADO = '2026-2027';

// ── Aritmética de calendario ────────────────────────────────────────────────

const MS_DIA = 86_400_000;

function iso(anio: number, mes: number, dia: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Día de la semana en UTC: 0 domingo … 6 sábado. */
function diaSemana(anio: number, mes: number, dia: number): number {
  return new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
}

function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** «El tercer lunes de marzo». Así está escrita la ley, así se calcula. */
export function nEsimoDiaSemana(
  anio: number,
  mes: number,
  diaDeLaSemana: number,
  n: number,
): string {
  let vistos = 0;
  for (let d = 1; d <= diasDelMes(anio, mes); d++) {
    if (diaSemana(anio, mes, d) === diaDeLaSemana) {
      vistos++;
      if (vistos === n) return iso(anio, mes, d);
    }
  }
  throw new Error(`No hay ${n}.º día ${diaDeLaSemana} en ${anio}-${mes}`);
}

/** El último viernes del mes: la sesión ordinaria del Consejo Técnico. */
export function ultimoDiaSemana(anio: number, mes: number, diaDeLaSemana: number): string {
  for (let d = diasDelMes(anio, mes); d >= 1; d--) {
    if (diaSemana(anio, mes, d) === diaDeLaSemana) return iso(anio, mes, d);
  }
  throw new Error(`Mes imposible: ${anio}-${mes}`);
}

/**
 * Domingo de Resurrección por el algoritmo de Meeus/Jones/Butcher (gregoriano).
 * De él cuelga la Semana Santa, que es la única vacación escolar mexicana con
 * una fecha deducible: las demás las fija la SEP a mano cada ciclo.
 */
export function domingoDePascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(anio, mes, dia);
}

/** Los días hábiles (lunes a viernes) de un rango inclusivo. */
export function habilesEntre(desdeIso: string, hastaIso: string): string[] {
  const salida: string[] = [];
  let t = Date.parse(`${desdeIso}T00:00:00Z`);
  const fin = Date.parse(`${hastaIso}T00:00:00Z`);
  while (t <= fin) {
    const d = new Date(t);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) salida.push(d.toISOString().slice(0, 10));
    t += MS_DIA;
  }
  return salida;
}

// ── El ciclo ────────────────────────────────────────────────────────────────

/**
 * Descansos obligatorios de la Ley Federal del Trabajo, art. 74, que caen
 * dentro del ciclo escolar 2026-2027.
 *
 * No están todos los del artículo: el 1.º de enero y el 25 de diciembre sí,
 * pero el 1.º de diciembre de cada seis años (fr. VIII, transmisión del
 * Poder Ejecutivo) toca en 2030, no en este ciclo. Los que son «primer /
 * tercer lunes» se calculan; los de fecha fija se escriben.
 */
function festivosDeLey(): DiaOficial[] {
  const f = (fecha: string, motivo: string): DiaOficial => ({
    fecha,
    tipo: 'FESTIVO_OFICIAL',
    motivo,
    origen: 'LEY',
  });
  return [
    f('2026-09-16', 'Aniversario de la Independencia — LFT art. 74 fr. VI (16 de septiembre)'),
    f(
      nEsimoDiaSemana(2026, 11, 1, 3),
      'Aniversario de la Revolución — LFT art. 74 fr. VII (tercer lunes de noviembre, en conmemoración del 20)',
    ),
    f('2026-12-25', 'Navidad — LFT art. 74 fr. IX (25 de diciembre)'),
    f('2027-01-01', 'Año Nuevo — LFT art. 74 fr. I (1.º de enero)'),
    f(
      nEsimoDiaSemana(2027, 2, 1, 1),
      'Día de la Constitución — LFT art. 74 fr. II (primer lunes de febrero, en conmemoración del 5)',
    ),
    f(
      nEsimoDiaSemana(2027, 3, 1, 3),
      'Natalicio de Benito Juárez — LFT art. 74 fr. III (tercer lunes de marzo, en conmemoración del 21)',
    ),
    f('2027-05-01', 'Día del Trabajo — LFT art. 74 fr. V (1.º de mayo)'),
  ];
}

/**
 * Sesiones ordinarias del Consejo Técnico Escolar: último viernes de cada mes
 * del ciclo. Sin ellas el sistema avisa de doscientas faltas un viernes al mes.
 *
 * Dos meses quedan fuera y hay que decir por qué, no callarlo:
 *  - Diciembre 2026: su último viernes es el 25, que es Navidad y cae en
 *    vacaciones. La SEP adelanta esa sesión y la fecha no se deduce.
 *  - Marzo 2027: su último viernes es el 26, Viernes Santo (la Pascua cae el
 *    28). También se mueve, y tampoco se deduce.
 * Las dos hay que cargarlas a mano cuando salga el calendario del ciclo.
 */
function consejosTecnicos(): DiaOficial[] {
  const meses: [number, number][] = [
    [2026, 9],
    [2026, 10],
    [2026, 11],
    [2027, 1],
    [2027, 2],
    [2027, 4],
    [2027, 5],
    [2027, 6],
  ];
  return meses.map(([anio, mes]) => ({
    fecha: ultimoDiaSemana(anio, mes, 5),
    tipo: 'CONSEJO_TECNICO' as const,
    motivo:
      'Consejo Técnico Escolar, sesión ordinaria — último viernes del mes (Lineamientos del CTE, SEP). ' +
      'Confirmar contra el calendario del ciclo publicado por la SEP.',
    origen: 'NORMA_SEP' as const,
  }));
}

/**
 * Periodos vacacionales. Aquí se acaba lo deducible y empieza lo estimado, y
 * la diferencia va escrita en cada renglón.
 *
 * La Semana Santa sí sale de una regla —cuelga del Domingo de Resurrección,
 * que el 2027 cae el 28 de marzo—, pero cuántas semanas de primavera da la
 * SEP y dónde exactamente empieza el descanso de invierno son decisiones que
 * se publican ciclo a ciclo.
 *
 * Se siembran igualmente porque la alternativa es peor: una tabla sin el
 * descanso de invierno es un aviso masivo el 22 de diciembre. Se siembran
 * marcados, para que dirección los corrija en diez segundos en vez de
 * descubrirlos con el teléfono sonando.
 */
function vacacionesEstimadas(): DiaOficial[] {
  const pascua = domingoDePascua(2027); // 2027-03-28
  const lunesSanto = new Date(Date.parse(`${pascua}T00:00:00Z`) - 6 * MS_DIA)
    .toISOString()
    .slice(0, 10);
  const viernesSiguiente = new Date(Date.parse(`${pascua}T00:00:00Z`) + 5 * MS_DIA)
    .toISOString()
    .slice(0, 10);

  const invierno = habilesEntre('2026-12-21', '2027-01-08').map((fecha) => ({
    fecha,
    tipo: 'VACACIONES' as const,
    motivo:
      'Vacaciones de invierno — ESTIMADO: la SEP fija el periodo cada ciclo. Confirmar y corregir.',
    origen: 'ESTIMADO' as const,
  }));

  const primavera = habilesEntre(lunesSanto, viernesSiguiente).map((fecha) => ({
    fecha,
    tipo: 'VACACIONES' as const,
    motivo:
      `Vacaciones de primavera — derivadas del Domingo de Resurrección (${pascua}). ` +
      'La Semana Santa es firme; la segunda semana es ESTIMADA. Confirmar.',
    origen: 'ESTIMADO' as const,
  }));

  return [...invierno, ...primavera];
}

/**
 * El ciclo completo, ordenado y sin fechas repetidas. Cuando un festivo de
 * ley cae dentro de un periodo estimado gana el de ley: el esquema solo
 * admite un renglón por (inquilino, fecha, nivel) y el motivo que hay que
 * conservar es el que no se discute.
 */
export function calendarioOficial2026_2027(
  opciones: { incluirEstimados?: boolean } = {},
): DiaOficial[] {
  const incluirEstimados = opciones.incluirEstimados ?? true;
  const porFecha = new Map<string, DiaOficial>();
  const prioridad: Record<OrigenDia, number> = { LEY: 3, NORMA_SEP: 2, ESTIMADO: 1 };

  const candidatos = [
    ...festivosDeLey(),
    ...consejosTecnicos(),
    ...(incluirEstimados ? vacacionesEstimadas() : []),
  ];

  for (const d of candidatos) {
    const previo = porFecha.get(d.fecha);
    if (!previo || prioridad[d.origen] > prioridad[previo.origen]) porFecha.set(d.fecha, d);
  }

  return [...porFecha.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}
