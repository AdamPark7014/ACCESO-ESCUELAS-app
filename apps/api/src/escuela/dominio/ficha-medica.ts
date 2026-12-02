/**
 * Ficha médica y de emergencia del alumno. Pura: no toca Prisma.
 *
 * Es el dato más delicado del producto después del rostro: le dice a un
 * maestro que el niño es alérgico a la penicilina y a quién llamar si se
 * desmaya, y le diría a cualquier otro algo que no le incumbe. Aquí viven las
 * tres reglas que no pueden depender de la pantalla:
 *
 *  1. **Qué se acepta** (`normalizarFicha`): tipos, topes y teléfonos; nada de
 *     campos de más, nada de listas infinitas, ningún carácter de control.
 *  2. **Qué ve cada quien** (`recortarFicha`): el maestro de su grupo ve lo que
 *     sirve en el salón y en una excursión (alergias, padecimientos,
 *     medicamentos, indicaciones y contactos), no la póliza ni el médico.
 *  3. **Quién escribe** (`puedeEditarFicha`): el tutor la de sus hijos,
 *     siempre; la escuela, solo con el consentimiento DATOS_SALUD vigente
 *     (dato sensible, LFPDPPP art. 9); el maestro, nunca.
 */

export const TIPOS_SANGRE = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;
export type TipoSangre = (typeof TIPOS_SANGRE)[number];

export const GRAVEDADES = ['LEVE', 'MODERADA', 'GRAVE'] as const;
export type Gravedad = (typeof GRAVEDADES)[number];

export interface Alergia {
  sustancia: string;
  reaccion: string;
  gravedad: Gravedad;
}

export interface Medicamento {
  nombre: string;
  dosis: string;
  horario: string;
}

export interface ContactoEmergencia {
  nombre: string;
  parentesco: string;
  /** Solo dígitos, 10 a 13 (con lada internacional). */
  telefono: string;
  puedeRecoger: boolean;
}

export interface DatosFicha {
  tipoSangre: TipoSangre | null;
  alergias: Alergia[];
  padecimientos: string;
  medicamentos: Medicamento[];
  indicaciones: string;
  contactos: ContactoEmergencia[];
  seguroAseguradora: string | null;
  seguroPoliza: string | null;
  medicoNombre: string | null;
  medicoTelefono: string | null;
}

export const TOPES = {
  alergias: 30,
  medicamentos: 20,
  contactos: 5,
  textoCorto: 80,
  nombre: 120,
  parentesco: 40,
  reaccion: 200,
  textoLargo: 1000,
  poliza: 40,
} as const;

export type ResultadoFicha = { ok: true; datos: DatosFicha } | { ok: false; errores: string[] };

/** Quita caracteres de control (salvo saltos de línea) y espacios de las orillas. */
function limpiar(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
}

function opcional(v: unknown): string | null {
  const t = limpiar(v);
  return t ? t : null;
}

/** Deja solo dígitos; acepta 10 (México) a 13 (con lada internacional). */
export function normalizarTelefono(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const d = v.replace(/\D/g, '');
  return d.length >= 10 && d.length <= 13 ? d : null;
}

function texto(errores: string[], v: unknown, etiqueta: string, tope: number): string {
  const t = limpiar(v);
  if (t.length > tope) errores.push(`${etiqueta}: máximo ${tope} caracteres.`);
  return t;
}

function lista(v: unknown): unknown[] | null {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : null;
}

/**
 * Valida y normaliza lo que llega. Devuelve todos los errores juntos, para
 * que la pantalla los enseñe de una vez y no uno por guardado.
 */
export function normalizarFicha(entrada: unknown): ResultadoFicha {
  const errores: string[] = [];
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    return { ok: false, errores: ['La ficha llegó vacía o con un formato que no se entiende.'] };
  }
  const e = entrada as Record<string, unknown>;

  let tipoSangre: TipoSangre | null = null;
  const ts = limpiar(e.tipoSangre).toUpperCase().replace(/\s/g, '');
  if (ts) {
    if ((TIPOS_SANGRE as readonly string[]).includes(ts)) tipoSangre = ts as TipoSangre;
    else errores.push('Tipo de sangre: elige uno de O+, O-, A+, A-, B+, B-, AB+ o AB-.');
  }

  const alergiasCrudas = lista(e.alergias);
  const alergias: Alergia[] = [];
  if (!alergiasCrudas) errores.push('Alergias: deben ir como lista.');
  else {
    if (alergiasCrudas.length > TOPES.alergias) errores.push(`Alergias: máximo ${TOPES.alergias}.`);
    alergiasCrudas.slice(0, TOPES.alergias).forEach((a, i) => {
      const x = (a ?? {}) as Record<string, unknown>;
      const sustancia = texto(errores, x.sustancia, `Alergia ${i + 1}`, TOPES.textoCorto);
      const reaccion = texto(errores, x.reaccion, `Reacción de la alergia ${i + 1}`, TOPES.reaccion);
      const gravedad = limpiar(x.gravedad).toUpperCase();
      if (!sustancia) return errores.push(`Alergia ${i + 1}: escribe a qué es alérgico.`);
      if (!(GRAVEDADES as readonly string[]).includes(gravedad)) {
        return errores.push(`Alergia ${i + 1}: la gravedad es leve, moderada o grave.`);
      }
      alergias.push({ sustancia, reaccion, gravedad: gravedad as Gravedad });
    });
  }

  const medsCrudos = lista(e.medicamentos);
  const medicamentos: Medicamento[] = [];
  if (!medsCrudos) errores.push('Medicamentos: deben ir como lista.');
  else {
    if (medsCrudos.length > TOPES.medicamentos) errores.push(`Medicamentos: máximo ${TOPES.medicamentos}.`);
    medsCrudos.slice(0, TOPES.medicamentos).forEach((m, i) => {
      const x = (m ?? {}) as Record<string, unknown>;
      const nombre = texto(errores, x.nombre, `Medicamento ${i + 1}`, TOPES.textoCorto);
      const dosis = texto(errores, x.dosis, `Dosis del medicamento ${i + 1}`, TOPES.textoCorto);
      const horario = texto(errores, x.horario, `Horario del medicamento ${i + 1}`, TOPES.textoCorto);
      if (!nombre) return errores.push(`Medicamento ${i + 1}: escribe su nombre.`);
      medicamentos.push({ nombre, dosis, horario });
    });
  }

  const contactosCrudos = lista(e.contactos);
  const contactos: ContactoEmergencia[] = [];
  if (!contactosCrudos) errores.push('Contactos: deben ir como lista.');
  else {
    if (contactosCrudos.length > TOPES.contactos) errores.push(`Contactos: máximo ${TOPES.contactos}.`);
    contactosCrudos.slice(0, TOPES.contactos).forEach((c, i) => {
      const x = (c ?? {}) as Record<string, unknown>;
      const nombre = texto(errores, x.nombre, `Contacto ${i + 1}`, TOPES.nombre);
      const parentesco = texto(errores, x.parentesco, `Parentesco del contacto ${i + 1}`, TOPES.parentesco);
      const telefono = normalizarTelefono(x.telefono);
      if (!nombre) return errores.push(`Contacto ${i + 1}: escribe su nombre.`);
      if (!telefono) return errores.push(`Contacto ${i + 1}: el teléfono debe tener 10 dígitos (o lada internacional).`);
      contactos.push({ nombre, parentesco, telefono, puedeRecoger: x.puedeRecoger === true });
    });
    const repetidos = contactos.map((c) => c.telefono).filter((t, i, a) => a.indexOf(t) !== i);
    if (repetidos.length) errores.push('Contactos: hay un teléfono repetido.');
  }

  const padecimientos = texto(errores, e.padecimientos, 'Padecimientos', TOPES.textoLargo);
  const indicaciones = texto(errores, e.indicaciones, 'Qué hacer en una emergencia', TOPES.textoLargo);
  const seguroAseguradora = opcional(e.seguroAseguradora);
  const seguroPoliza = opcional(e.seguroPoliza);
  const medicoNombre = opcional(e.medicoNombre);
  if (seguroAseguradora && seguroAseguradora.length > TOPES.textoCorto) errores.push(`Aseguradora: máximo ${TOPES.textoCorto} caracteres.`);
  if (seguroPoliza && seguroPoliza.length > TOPES.poliza) errores.push(`Póliza: máximo ${TOPES.poliza} caracteres.`);
  if (medicoNombre && medicoNombre.length > TOPES.nombre) errores.push(`Médico: máximo ${TOPES.nombre} caracteres.`);
  let medicoTelefono: string | null = null;
  if (opcional(e.medicoTelefono)) {
    medicoTelefono = normalizarTelefono(e.medicoTelefono);
    if (!medicoTelefono) errores.push('Teléfono del médico: debe tener 10 dígitos (o lada internacional).');
  }

  if (errores.length) return { ok: false, errores };
  return {
    ok: true,
    datos: {
      tipoSangre,
      alergias,
      padecimientos,
      medicamentos,
      indicaciones,
      contactos,
      seguroAseguradora,
      seguroPoliza,
      medicoNombre,
      medicoTelefono,
    },
  };
}

/** Quién mira la ficha. Lo decide el servicio con el vínculo real. */
export type LectorFicha = 'PLANTEL' | 'TUTOR' | 'DOCENTE';

/** Lo que el maestro no necesita para cuidar al niño en el salón o una salida. */
const SOLO_PLANTEL_Y_FAMILIA = ['seguroAseguradora', 'seguroPoliza', 'medicoNombre', 'medicoTelefono'] as const;

export function recortarFicha<T extends DatosFicha>(ficha: T, lector: LectorFicha): T {
  if (lector !== 'DOCENTE') return ficha;
  const copia = { ...ficha };
  for (const k of SOLO_PLANTEL_Y_FAMILIA) (copia as Record<string, unknown>)[k] = null;
  return copia;
}

/** ¿Hay algo que el maestro deba saber de un vistazo? (alergia grave o padecimiento). */
export function hayAlerta(ficha: Pick<DatosFicha, 'alergias' | 'padecimientos'> | null): boolean {
  if (!ficha) return false;
  return ficha.alergias.some((a) => a.gravedad === 'GRAVE') || ficha.padecimientos.trim().length > 0;
}

export type MotivoNoEdita = 'ES_DOCENTE' | 'SIN_CONSENTIMIENTO_SALUD';

export function puedeEditarFicha(
  lector: LectorFicha,
  consentimientoSaludVigente: boolean,
): { permitido: true } | { permitido: false; motivo: MotivoNoEdita } {
  if (lector === 'TUTOR') return { permitido: true };
  if (lector === 'DOCENTE') return { permitido: false, motivo: 'ES_DOCENTE' };
  return consentimientoSaludVigente
    ? { permitido: true }
    : { permitido: false, motivo: 'SIN_CONSENTIMIENTO_SALUD' };
}
