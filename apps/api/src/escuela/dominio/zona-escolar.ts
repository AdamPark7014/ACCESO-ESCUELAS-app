/**
 * El día escolar, medido en la zona horaria del colegio.
 *
 * El bug que corrige: los tableros calculaban «hoy» con
 * `Date.UTC(...getUTCFullYear/Month/Date)`, es decir el día del meridiano de
 * Greenwich. México va detrás, así que a partir de las 18:00 locales el
 * servidor ya está en el día siguiente y la ventana consultada arranca a las
 * 18:00 de HOY. Un director que abre el panel a las 7 de la noche veía CERO
 * marcajes con la escuela llena: las entradas de las 7:45 de la mañana caían
 * fuera de la ventana.
 *
 * No se resta -6 a mano. México abolió el horario de verano en casi todo el
 * país (decreto DOF 30-oct-2022), pero la franja fronteriza norte lo conserva
 * para ir a la par de Estados Unidos — un colegio en Tijuana sí cambia de
 * hora dos veces al año, y su día dura 23 o 25 horas esos dos días. Quien
 * sabe qué reglas aplican a cada fecha es la base de datos tz del runtime, y
 * se le pregunta con `Intl.DateTimeFormat`. Un `-6` constante sería correcto
 * en Puebla y falso en Tijuana y en Cancún.
 *
 * Dominio puro: sin Prisma, sin Nest. Recibe el instante y la zona; solo lee
 * el reloj o el entorno cuando el llamador no le pasa nada.
 */

/** Zona por omisión. La mayoría del país vive aquí (UTC-6 todo el año). */
export const ZONA_ESCOLAR_POR_OMISION = 'America/Mexico_City';

/** Nombre de la variable de entorno que la sobreescribe, por colegio. */
export const VARIABLE_ZONA = 'ZONA_ESCOLAR';

export interface VentanaDia {
  /** Instante UTC de las 00:00 locales. */
  inicio: Date;
  /** Instante UTC de las 00:00 locales del día siguiente (excluyente). */
  fin: Date;
}

const MS_DIA = 86_400_000;

/**
 * Un formateador por zona: construirlos es caro y estos se usan una vez por
 * petición del panel.
 */
const formateadores = new Map<string, Intl.DateTimeFormat>();

function formateador(zona: string): Intl.DateTimeFormat {
  let f = formateadores.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      // h23 evita el «24» que algunos locales usan para la medianoche.
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formateadores.set(zona, f);
  }
  return f;
}

export function esZonaValida(zona: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

let yaAvisoZonaInvalida = false;

/**
 * Zona del colegio. `ZONA_ESCOLAR` la manda; si trae basura se avisa una vez
 * y se sigue con la de omisión — un typo en el `.env` no debe tumbar la API,
 * pero tampoco debe pasar callando.
 */
export function zonaEscolar(entorno: NodeJS.Dict<string> = process.env): string {
  const declarada = (entorno[VARIABLE_ZONA] ?? '').trim();
  if (!declarada) return ZONA_ESCOLAR_POR_OMISION;
  if (esZonaValida(declarada)) return declarada;
  if (!yaAvisoZonaInvalida) {
    yaAvisoZonaInvalida = true;
    console.warn(
      `${VARIABLE_ZONA}="${declarada}" no es una zona IANA reconocida; ` +
        `se usa ${ZONA_ESCOLAR_POR_OMISION}.`,
    );
  }
  return ZONA_ESCOLAR_POR_OMISION;
}

interface PartesLocales {
  anio: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
}

function partesEnZona(instante: Date, zona: string): PartesLocales {
  const partes = formateador(zona).formatToParts(instante);
  const leer = (tipo: string): number => {
    const p = partes.find((x) => x.type === tipo);
    if (!p) throw new Error(`Intl no devolvió «${tipo}» para la zona ${zona}`);
    return Number(p.value);
  };
  return {
    anio: leer('year'),
    mes: leer('month'),
    dia: leer('day'),
    hora: leer('hour'),
    minuto: leer('minute'),
    segundo: leer('second'),
  };
}

/**
 * Desfase de la zona en ese instante, en milisegundos (México: -21_600_000).
 * Se calcula, no se declara: es lo que hace que Tijuana funcione.
 */
export function desfaseZonaMs(instante: Date, zona: string): number {
  const p = partesEnZona(instante, zona);
  const comoSiFueraUtc = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  // formatToParts no da milisegundos: se compara contra el instante truncado
  // al segundo para que la resta sea exacta.
  const truncado = Math.floor(instante.getTime() / 1000) * 1000;
  return comoSiFueraUtc - truncado;
}

function dosDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

/** Fecha del calendario local, «YYYY-MM-DD». */
export function fechaEnZona(instante: Date, zona: string): string {
  const p = partesEnZona(instante, zona);
  return `${p.anio}-${dosDigitos(p.mes)}-${dosDigitos(p.dia)}`;
}

/** Hoy según el colegio, no según Greenwich. */
export function hoyEnZona(
  opciones: { ahora?: Date; zona?: string } = {},
): string {
  return fechaEnZona(opciones.ahora ?? new Date(), opciones.zona ?? zonaEscolar());
}

function normalizarFecha(fecha: string | Date): string {
  if (fecha instanceof Date) return fecha.toISOString().slice(0, 10);
  const limpia = (fecha ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpia)) {
    throw new Error(`Fecha inválida: ${String(fecha)}`);
  }
  return limpia;
}

function sumarUnDiaDeCalendario(fechaIso: string): string {
  const ms = Date.parse(`${fechaIso}T00:00:00Z`) + MS_DIA;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Instante UTC en que empieza ese día del calendario local.
 *
 * Dos pasadas: la primera adivina con el desfase que rige a la medianoche
 * UTC y la segunda corrige si el salto de horario cae dentro del día (el caso
 * de la frontera norte en marzo y en noviembre).
 */
export function inicioDelDiaEnZona(fecha: string | Date, zona: string): Date {
  const iso = normalizarFecha(fecha);
  const comoUtc = Date.parse(`${iso}T00:00:00Z`);
  const aproximado = comoUtc - desfaseZonaMs(new Date(comoUtc), zona);
  const corregido = comoUtc - desfaseZonaMs(new Date(aproximado), zona);
  return new Date(corregido);
}

/**
 * Ventana [inicio, fin) de un día del calendario escolar. El fin se calcula
 * como el inicio del día SIGUIENTE, no como inicio+24h: así el día del
 * cambio de horario dura las 23 o 25 horas que de verdad duró.
 */
export function ventanaDelDia(fecha: string | Date, zona: string): VentanaDia {
  const iso = normalizarFecha(fecha);
  return {
    inicio: inicioDelDiaEnZona(iso, zona),
    fin: inicioDelDiaEnZona(sumarUnDiaDeCalendario(iso), zona),
  };
}

/**
 * La ventana de «hoy» que consultan el resumen del panel y el doctor escolar.
 * Es la única función que deberían llamar los servicios.
 */
export function ventanaDeHoy(
  opciones: { ahora?: Date; zona?: string } = {},
): VentanaDia {
  const zona = opciones.zona ?? zonaEscolar();
  const ahora = opciones.ahora ?? new Date();
  return ventanaDelDia(fechaEnZona(ahora, zona), zona);
}
