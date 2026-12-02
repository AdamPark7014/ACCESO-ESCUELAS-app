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
  'CUENTA_ALUMNO',
  'DATOS_SALUD',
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
    // Primero las vivas y, entre ellas, la sellada sobre el aviso vigente: una
    // firma vieja no puede tapar la que el tutor acaba de dar sobre el nuevo.
    .sort(
      (a, b) =>
        Number(b.estado === 'OTORGADO') - Number(a.estado === 'OTORGADO') ||
        Number(b.avisoHash === aviso.hash) - Number(a.avisoHash === aviso.hash),
    )[0];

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

/**
 * ¿Queda alguna autorización viva para tratar el rostro de este alumno?
 *
 * Esto NO es `puedeEnrolarRostro`, y la diferencia es deliberada: **aquí no se
 * mira el hash del aviso.** Enrolar un rostro nuevo con un aviso viejo no vale
 * —el papá tiene que volver a leer lo que firma—, pero seguir reconociendo un
 * rostro ya enrolado sí, porque la autorización que se dio era válida cuando
 * se dio. Si esta función mirara el hash, el día que la escuela publique una
 * versión nueva de su aviso **se quedan fuera todos los niños a la vez**, en la
 * banqueta, a las siete de la mañana. Ver el bloque de abajo.
 *
 * Lo que sí exige, porque no depende de una fecha sino de quién firmó:
 *   · una autorización FACIAL_BIOMETRICO que siga OTORGADA,
 *   · de un tutor que **conserve** la facultad de consentir,
 *   · dada por un medio escrito (art. 8: dato sensible, consentimiento
 *     expreso y por escrito).
 *
 * Sirve para mantener honesto el espejo `Persona.consintioBiometricos`, que es
 * lo que de verdad decide si el torniquete acepta la cara. Ese espejo se
 * escribía a mano en dos sitios y mentía en los dos: revocar la firma del padre
 * lo apagaba aunque la madre siguiera autorizando, y desvincular al único tutor
 * con facultad lo dejaba encendido sin nadie detrás.
 */
export function hayConsentimientoFacialVigente(
  consentimientos: ConsentimientoVista[],
): boolean {
  return consentimientos.some(
    (c) =>
      c.proposito === 'FACIAL_BIOMETRICO' &&
      c.estado === 'OTORGADO' &&
      c.tutorPuedeConsentir &&
      MEDIOS_ESCRITOS.includes(c.medio),
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   NO existe `puedeUsarAccesoFacial`, y es a propósito.

   Aquí había una función con ese nombre que devolvía, tal cual, el veredicto
   de ENROLAR. Nunca la llamó nadie, y menos mal: enrolar y pasar por el
   torniquete son preguntas distintas, y la de enrolar es más estricta.

   `puedeEnrolarRostro` niega con `AVISO_DESACTUALIZADO` en cuanto el hash del
   aviso vigente deja de coincidir con el que se selló al firmar. Eso es
   correcto para tomar un rostro nuevo: el aviso cambió, que la familia vuelva
   a leerlo. Pero si esa misma regla decidiera el paso por la puerta, el día
   que la escuela publique una versión nueva de su aviso **se quedan fuera
   todos los niños a la vez**, en la banqueta, a las siete de la mañana.

   El paso se decide con `Persona.consintioBiometricos`, que es lo que apaga
   una revocación, y con `evaluarAccesoEscolar` (ver `dominio/acceso.ts`).
   Si algún día hace falta una comprobación de consentimiento en la puerta,
   se escribe con sus propias reglas y se razona qué pasa con un aviso nuevo.
   No reintroduzcas el alias.
   ══════════════════════════════════════════════════════════════════════════ */
