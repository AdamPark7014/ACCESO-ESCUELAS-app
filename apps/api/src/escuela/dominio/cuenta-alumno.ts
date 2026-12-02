/**
 * ¿Se le puede abrir cuenta propia a este alumno? Pura: no toca Prisma.
 *
 * Decisión de Adam (01-12-2026): todos los alumnos tienen cuenta, pero la de un
 * menor solo se abre con el consentimiento `CUENTA_ALUMNO` de un tutor que
 * pueda consentir, sellado sobre el aviso de privacidad vigente. Es la misma
 * regla que el resto de propósitos (`evaluarConsentimiento`), sin el requisito
 * de medio escrito que solo aplica a biométricos.
 *
 * Universidad no pide consentimiento: el alumno es mayor de edad. El nivel
 * UNIVERSIDAD todavía no existe en el esquema; cuando entre, basta con
 * agregarlo a `NIVELES_SIN_TUTOR`.
 */
import {
  type AvisoVigente,
  type ConsentimientoVista,
  type MotivoBloqueo,
  evaluarConsentimiento,
} from './consentimiento';

export const NIVELES_SIN_TUTOR: readonly string[] = Object.freeze([]);

export type MotivoCuentaAlumno = MotivoBloqueo | 'ALUMNO_INACTIVO';

export interface VeredictoCuentaAlumno {
  permitido: boolean;
  motivo?: MotivoCuentaAlumno;
  /** true cuando el permiso sale de la edad (universidad) y no de una firma. */
  sinTutor?: boolean;
}

export function puedeAbrirCuentaAlumno(entrada: {
  activo: boolean;
  nivel: string;
  aviso: AvisoVigente | null;
  consentimientos: ConsentimientoVista[];
}): VeredictoCuentaAlumno {
  if (!entrada.activo) return { permitido: false, motivo: 'ALUMNO_INACTIVO' };
  if (NIVELES_SIN_TUTOR.includes(entrada.nivel)) return { permitido: true, sinTutor: true };
  const v = evaluarConsentimiento('CUENTA_ALUMNO', entrada.aviso, entrada.consentimientos);
  return v.permitido ? { permitido: true } : { permitido: false, motivo: v.motivo };
}

/**
 * ¿Sigue viva la autorización de una cuenta ya abierta?
 *
 * Como en el rostro (`hayConsentimientoFacialVigente`), aquí no se mira el hash
 * del aviso: si la escuela publica una versión nueva, no se apagan de golpe las
 * cuentas de todos los alumnos. Lo que sí apaga la cuenta es que ningún tutor
 * con facultad la siga autorizando.
 */
export function cuentaAlumnoSigueAutorizada(
  nivel: string,
  consentimientos: ConsentimientoVista[],
): boolean {
  if (NIVELES_SIN_TUTOR.includes(nivel)) return true;
  return consentimientos.some(
    (c) => c.proposito === 'CUENTA_ALUMNO' && c.estado === 'OTORGADO' && c.tutorPuedeConsentir,
  );
}
