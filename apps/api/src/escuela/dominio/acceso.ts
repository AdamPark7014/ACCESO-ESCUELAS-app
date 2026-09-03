/**
 * Motor de decisión de acceso escolar. Puro y fail-closed.
 * Hikvision abre el relé; nosotros decidimos si el marcaje cuenta
 * y si un enrolamiento/apertura remota debe proceder.
 */

export type NivelEscolar = 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA';
export type MetodoAcceso = 'facial' | 'qr' | 'tarjeta' | 'pin' | 'manual';

export interface ContextoAcceso {
  alumnoActivo: boolean;
  nivel: NivelEscolar;
  credencialAlterna: boolean;
  metodo: MetodoAcceso;
  facialPermitido: boolean;
  dispositivoOnline: boolean;
}

export type CodigoAcceso =
  | 'PERMITIDO'
  | 'ALUMNO_INACTIVO'
  | 'DISPOSITIVO_CAIDO'
  | 'FACIAL_SIN_CONSENTIMIENTO'
  | 'PREESCOLAR_REQUIERE_ALTERNA';

export interface DecisionAcceso {
  permitido: boolean;
  codigo: CodigoAcceso;
  openGate: boolean;
}

export function evaluarAccesoEscolar(ctx: ContextoAcceso): DecisionAcceso {
  if (!ctx.alumnoActivo) {
    return { permitido: false, codigo: 'ALUMNO_INACTIVO', openGate: false };
  }
  if (!ctx.dispositivoOnline) {
    return { permitido: false, codigo: 'DISPOSITIVO_CAIDO', openGate: false };
  }
  if (ctx.metodo === 'facial' && !ctx.facialPermitido) {
    return { permitido: false, codigo: 'FACIAL_SIN_CONSENTIMIENTO', openGate: false };
  }
  if (ctx.nivel === 'PREESCOLAR' && ctx.metodo === 'facial' && !ctx.credencialAlterna) {
    // La terminal MinMoe sugiere 1.40–1.90 m. Un niño de 6 años ~1.15 m.
    // Preescolar exige QR/tarjeta de respaldo; el facial es opt-in con pedestal bajo.
    return { permitido: false, codigo: 'PREESCOLAR_REQUIERE_ALTERNA', openGate: false };
  }
  return { permitido: true, codigo: 'PERMITIDO', openGate: true };
}
