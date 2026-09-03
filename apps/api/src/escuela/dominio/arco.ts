/**
 * Reloj ARCO (LFPDPPP). Dominio puro: no Prisma, no HCT, no afirma cumplimiento.
 *
 * Plazos en días naturales: 20 para responder (+10 prórroga única avisada
 * dentro del plazo original) y 15 para ejecutar lo concedido. El reloj se
 * calcula desde `recibidaEn` / `respondidaEn`; nunca se teclea una fecha límite.
 *
 * Recibir una solicitud y concederla son actos distintos — este módulo solo
 * mide el tiempo.
 */

export const DIAS_RESPUESTA_ARCO = 20;
export const DIAS_PRORROGA_ARCO = 10;
export const DIAS_EJECUCION_ARCO = 15;
/** Umbral: en riesgo si faltan ≤ N días o ya venció. */
export const UMBRAL_RIESGO_DIAS = 5;

const DIA_MS = 86_400_000;

export function soloFecha(iso: string | Date): string {
  if (iso instanceof Date) return iso.toISOString().slice(0, 10);
  return (iso ?? '').slice(0, 10);
}

function instante(fecha: string): number {
  const ms = Date.parse(`${soloFecha(fecha)}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new Error(`Fecha inválida: ${fecha}`);
  return ms;
}

export function sumarDiasNaturales(fecha: string | Date, dias: number): string {
  return new Date(instante(soloFecha(fecha)) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function diasNaturalesEntre(desde: string | Date, hasta: string | Date): number {
  return Math.round((instante(soloFecha(hasta)) - instante(soloFecha(desde))) / DIA_MS);
}

export type EntradaRelojArco = {
  recibidaEn: string | Date;
  ahora: string | Date;
  /** Si ya se respondió concediendo, arranca el reloj de ejecución. */
  respondidaEn?: string | Date | null;
  prorrogaUsada?: boolean;
  /** Solo CONCEDIDA (o pendiente de ejecución) activa venceEjecucion. */
  concedida?: boolean;
};

export type RelojArco = {
  venceRespuesta: string;
  /** null si aún no se concedió. */
  venceEjecucion: string | null;
  enRiesgo: boolean;
};

/**
 * Calcula plazos ARCO. La prórroga se cuelga del plazo original de 20 días
 * (no de la fecha en que se avisó).
 */
export function relojArco(entrada: EntradaRelojArco): RelojArco {
  const hoy = soloFecha(entrada.ahora);
  const original = sumarDiasNaturales(entrada.recibidaEn, DIAS_RESPUESTA_ARCO);
  const venceRespuesta = entrada.prorrogaUsada
    ? sumarDiasNaturales(original, DIAS_PRORROGA_ARCO)
    : original;

  const concedida = entrada.concedida === true && !!entrada.respondidaEn;
  const venceEjecucion = concedida
    ? sumarDiasNaturales(entrada.respondidaEn!, DIAS_EJECUCION_ARCO)
    : null;

  let enRiesgo = false;
  if (!entrada.respondidaEn) {
    const dias = diasNaturalesEntre(hoy, venceRespuesta);
    enRiesgo = dias <= UMBRAL_RIESGO_DIAS;
  } else if (venceEjecucion) {
    const dias = diasNaturalesEntre(hoy, venceEjecucion);
    enRiesgo = dias <= UMBRAL_RIESGO_DIAS;
  }

  return { venceRespuesta, venceEjecucion, enRiesgo };
}

export const AVISO_NO_CUMPLIMIENTO_LFPDPPP =
  'Esta plataforma no afirma cumplimiento de la LFPDPPP. El módulo ARCO es una herramienta operativa de plazos y bitácora; no sustituye asesoría jurídica ni el trabajo del responsable de datos de la escuela.';
