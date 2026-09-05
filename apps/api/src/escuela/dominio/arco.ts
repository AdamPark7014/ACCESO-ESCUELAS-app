/**
 * Reloj ARCO (LFPDPPP). Dominio puro: no Prisma, no HCT, no afirma cumplimiento.
 *
 * Plazos en DÍAS HÁBILES, porque la ley los define así:
 *
 *   Art. 2 fr. VIII — «Días: Días hábiles».
 *   Art. 31 — veinte días para comunicar la determinación y quince para
 *   hacerla efectiva; ambos «podrán ser ampliados una sola vez por un
 *   periodo igual» (la prórroga es de otros veinte días, no de diez).
 *
 * (Texto vigente: DOF 20-mar-2025, última reforma DOF 14-nov-2025.)
 *
 * Hábil aquí = de lunes a viernes. Los días festivos oficiales NO se
 * descuentan: haría falta un calendario por año y la ley no lo publica en
 * este ordenamiento. El efecto es un vencimiento conservador — el tablero
 * avisa antes de lo que exigiría el calendario real, nunca después.
 *
 * El reloj se calcula desde `recibidaEn` / `respondidaEn`; nunca se teclea
 * una fecha límite. Recibir una solicitud y concederla son actos distintos —
 * este módulo solo mide el tiempo.
 */

import { ZONA_ESCOLAR_POR_OMISION, fechaEnZona } from './zona-escolar';

export const DIAS_RESPUESTA_ARCO = 20;
/** Art. 31: «por un periodo igual» — la prórroga dura lo mismo que el plazo. */
export const DIAS_PRORROGA_ARCO = DIAS_RESPUESTA_ARCO;
export const DIAS_EJECUCION_ARCO = 15;
/** Umbral: en riesgo si faltan ≤ N días hábiles o ya venció. */
export const UMBRAL_RIESGO_DIAS = 5;

const DIA_MS = 86_400_000;
/** Tope de seguridad: ningún plazo de esta ley se acerca a estos años. */
const MAX_ITERACIONES = 40_000;

/**
 * El día del calendario **del plantel**, no el de Greenwich.
 *
 * Esto decía `iso.toISOString().slice(0, 10)`, que es la fecha UTC, y ahí
 * había un plazo legal mal contado. México va seis horas atrás: una solicitud
 * presentada un martes a las 19:30 se registraba como recibida el miércoles,
 * y los veinte días hábiles arrancaban un día tarde. Comprobado: presentada el
 * 1 de septiembre a las 19:30, el reloj la vencía el 30 en vez del 29.
 *
 * El error va en la dirección peligrosa. La escuela cree que le queda un día
 * más del que le queda, y el art. 31 no admite que se le pase por seis horas
 * de huso horario. Es la misma familia que el fallo del panel a las 18:00,
 * pero del lado del servidor y sin quien lo note hasta que llega la multa.
 *
 * Una cadena «YYYY-MM-DD» se corta tal cual: ya es un día del calendario y no
 * tiene hora que convertir.
 *
 * La zona va a fuego en CDMX, igual que en el resto de la plataforma. Es una
 * limitación conocida —un plantel de Tijuana contaría con la hora de la
 * capital— y el día que la API publique la zona del inquilino, se cambia aquí.
 */
export function soloFecha(iso: string | Date, zona: string = ZONA_ESCOLAR_POR_OMISION): string {
  if (iso instanceof Date) return fechaEnZona(iso, zona);
  return (iso ?? '').slice(0, 10);
}

function instante(fecha: string): number {
  const ms = Date.parse(`${soloFecha(fecha)}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new Error(`Fecha inválida: ${fecha}`);
  return ms;
}

/** Sábado o domingo en UTC. Sin festivos: ver nota de cabecera. */
export function esHabil(fecha: string | Date): boolean {
  const dia = new Date(instante(soloFecha(fecha))).getUTCDay();
  return dia !== 0 && dia !== 6;
}

export function sumarDiasNaturales(fecha: string | Date, dias: number): string {
  return new Date(instante(soloFecha(fecha)) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function diasNaturalesEntre(desde: string | Date, hasta: string | Date): number {
  return Math.round((instante(soloFecha(hasta)) - instante(soloFecha(desde))) / DIA_MS);
}

/**
 * Avanza `dias` días hábiles desde `fecha`. El día de partida no cuenta:
 * sumar 1 hábil a un viernes cae en lunes.
 */
export function sumarDiasHabiles(fecha: string | Date, dias: number): string {
  if (dias < 0) throw new Error('sumarDiasHabiles no admite días negativos');
  let ms = instante(soloFecha(fecha));
  let restantes = dias;
  let vueltas = 0;
  while (restantes > 0) {
    ms += DIA_MS;
    if (++vueltas > MAX_ITERACIONES) throw new Error('Plazo fuera de rango razonable');
    const dia = new Date(ms).getUTCDay();
    if (dia !== 0 && dia !== 6) restantes -= 1;
  }
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Días hábiles en el intervalo (desde, hasta]. Negativo si `hasta` quedó
 * atrás, para que el llamador distinga "faltan 3" de "venció hace 3".
 */
export function diasHabilesEntre(desde: string | Date, hasta: string | Date): number {
  const a = instante(soloFecha(desde));
  const b = instante(soloFecha(hasta));
  if (a === b) return 0;
  const signo = b > a ? 1 : -1;
  const inicio = Math.min(a, b);
  const fin = Math.max(a, b);
  let habiles = 0;
  let vueltas = 0;
  for (let ms = inicio + DIA_MS; ms <= fin; ms += DIA_MS) {
    if (++vueltas > MAX_ITERACIONES) throw new Error('Rango fuera de lo razonable');
    const dia = new Date(ms).getUTCDay();
    if (dia !== 0 && dia !== 6) habiles += 1;
  }
  return habiles * signo;
}

export type EntradaRelojArco = {
  recibidaEn: string | Date;
  ahora: string | Date;
  /** Si ya se respondió concediendo, arranca el reloj de ejecución. */
  respondidaEn?: string | Date | null;
  prorrogaUsada?: boolean;
  /** Solo CONCEDIDA (o pendiente de ejecución) activa venceEjecucion. */
  concedida?: boolean;
  /**
   * Cuándo se ejecutó lo concedido. Una solicitud ya cumplida sale del reloj:
   * sin esto seguía saliendo «en riesgo» para siempre y el tablero de la
   * escuela se llenaba de urgencias que ya nadie tiene que atender.
   */
  ejecutadaEn?: string | Date | null;
};

export type RelojArco = {
  venceRespuesta: string;
  /** null si aún no se concedió. */
  venceEjecucion: string | null;
  enRiesgo: boolean;
};

/**
 * Calcula plazos ARCO en días hábiles. La prórroga se cuelga del plazo
 * original (no de la fecha en que se avisó) y dura un periodo igual.
 */
export function relojArco(entrada: EntradaRelojArco): RelojArco {
  const hoy = soloFecha(entrada.ahora);
  const original = sumarDiasHabiles(entrada.recibidaEn, DIAS_RESPUESTA_ARCO);
  const venceRespuesta = entrada.prorrogaUsada
    ? sumarDiasHabiles(original, DIAS_PRORROGA_ARCO)
    : original;

  const concedida = entrada.concedida === true && !!entrada.respondidaEn;
  const venceEjecucion = concedida
    ? sumarDiasHabiles(entrada.respondidaEn!, DIAS_EJECUCION_ARCO)
    : null;

  // Lo ya ejecutado no corre ningún plazo: el trámite terminó.
  let enRiesgo = false;
  if (entrada.ejecutadaEn) {
    enRiesgo = false;
  } else if (!entrada.respondidaEn) {
    enRiesgo = diasHabilesEntre(hoy, venceRespuesta) <= UMBRAL_RIESGO_DIAS;
  } else if (venceEjecucion) {
    enRiesgo = diasHabilesEntre(hoy, venceEjecucion) <= UMBRAL_RIESGO_DIAS;
  }

  return { venceRespuesta, venceEjecucion, enRiesgo };
}

export const AVISO_NO_CUMPLIMIENTO_LFPDPPP =
  'Esta plataforma no afirma cumplimiento de la LFPDPPP. El módulo ARCO es una herramienta operativa de plazos y bitácora; no sustituye asesoría jurídica ni el trabajo del responsable de datos de la escuela.';
