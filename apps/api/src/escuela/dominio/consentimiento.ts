/**
 * Puerta de consentimiento para menores. Pura: no toca Prisma ni HCT.
 *
 * Un alumno no se enrola, no se le toma asistencia facial y no se le abre
 * el torniquete por rostro si el tutor no otorgó FACIAL_BIOMETRICO por escrito
 * (o equivalente autenticado) sobre el aviso vigente.
 */

export const PROPOSITOS = [
  'FACIAL_BIOMETRICO',
  'IMAGEN_ALUMNO',
  'COMUNICACIONES',
  'LMS',
  'ANALITICA',
] as const;
export type Proposito = (typeof PROPOSITOS)[number];

export type EstadoConsentimiento = 'OTORGADO' | 'REVOCADO';
export type MedioConsentimiento = 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';

export interface ConsentimientoVista {
  proposito: Proposito;
  estado: EstadoConsentimiento;
  medio: MedioConsentimiento;
  avisoHash: string;
  tutorPuedeConsentir: boolean;
}

export interface AvisoVigente {
  hash: string;
}

export type MotivoBloqueo =
  | 'SIN_AVISO_VIGENTE'
  | 'SIN_CONSENTIMIENTO'
  | 'REVOCADO'
  | 'AVISO_DESACTUALIZADO'
  | 'TUTOR_NO_PUEDE_CONSENTIR'
  | 'BIOMETRICO_NO_ESCRITO';

export interface Veredicto {
  permitido: boolean;
  motivo?: MotivoBloqueo;
}

const MEDIOS_ESCRITOS: MedioConsentimiento[] = [
  'FIRMA_ELECTRONICA',
  'FIRMA_AUTOGRAFA',
  'PORTAL_TUTOR',
];

export function evaluarConsentimiento(
  proposito: Proposito,
  aviso: AvisoVigente | null,
  consentimientos: ConsentimientoVista[],
): Veredicto {
  if (!aviso) return { permitido: false, motivo: 'SIN_AVISO_VIGENTE' };

  const vigente = consentimientos
    .filter((c) => c.proposito === proposito && c.tutorPuedeConsentir)
    .sort((a, b) => Number(b.estado === 'OTORGADO') - Number(a.estado === 'OTORGADO'))[0];

  if (!vigente) return { permitido: false, motivo: 'SIN_CONSENTIMIENTO' };
  if (!vigente.tutorPuedeConsentir) {
    return { permitido: false, motivo: 'TUTOR_NO_PUEDE_CONSENTIR' };
  }
  if (vigente.estado === 'REVOCADO') return { permitido: false, motivo: 'REVOCADO' };
  if (vigente.avisoHash !== aviso.hash) {
    return { permitido: false, motivo: 'AVISO_DESACTUALIZADO' };
  }
  if (proposito === 'FACIAL_BIOMETRICO' && !MEDIOS_ESCRITOS.includes(vigente.medio)) {
    return { permitido: false, motivo: 'BIOMETRICO_NO_ESCRITO' };
  }
  return { permitido: true };
}

export function puedeEnrolarRostro(
  aviso: AvisoVigente | null,
  consentimientos: ConsentimientoVista[],
): Veredicto {
  return evaluarConsentimiento('FACIAL_BIOMETRICO', aviso, consentimientos);
}

export function puedeUsarAccesoFacial(
  aviso: AvisoVigente | null,
  consentimientos: ConsentimientoVista[],
): Veredicto {
  return puedeEnrolarRostro(aviso, consentimientos);
}
