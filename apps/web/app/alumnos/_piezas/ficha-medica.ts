/**
 * La ficha médica, en lo que se puede decir mal. Pura —cero React— para
 * probarla con `tsx --test`.
 *
 * La regla de fondo: lo que salva a un niño se lee de un vistazo. Una alergia
 * grave va arriba, con su nombre, y no escondida en una lista; un teléfono se
 * enseña como se marca; y un campo vacío no se pinta como «Ninguna» (nadie
 * dijo que no tuviera alergias: nadie lo escribió).
 */
import type { FichaMedica, FichaMedicaEntrada, GravedadAlergia } from '../../../lib/api';

export const GRAVEDAD_LEGIBLE: Record<GravedadAlergia, string> = {
  LEVE: 'Leve',
  MODERADA: 'Moderada',
  GRAVE: 'Grave',
};

export const TIPOS_SANGRE = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

/** «222 123 4567» para 10 dígitos; con lada internacional, «+52 222 123 4567». */
export function telefonoLegible(t: string): string {
  const d = t.replace(/\D/g, '');
  const local = d.slice(-10);
  const base = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return d.length > 10 ? `+${d.slice(0, d.length - 10)} ${base}` : base;
}

/**
 * La frase de la alerta, o `null`. Las alergias graves primero y por nombre;
 * luego, si hay, que tiene un padecimiento (el texto completo va abajo).
 */
export function fraseDeAlerta(f: Pick<FichaMedica, 'alergias' | 'padecimientos'>): string | null {
  const graves = f.alergias.filter((a) => a.gravedad === 'GRAVE').map((a) => a.sustancia);
  const partes: string[] = [];
  if (graves.length === 1) partes.push(`Alergia grave a ${graves[0]}`);
  else if (graves.length > 1) partes.push(`Alergias graves a ${unir(graves)}`);
  if (f.padecimientos.trim()) partes.push(graves.length ? 'tiene un padecimiento' : 'Tiene un padecimiento');
  return partes.length ? partes.join(' y ') + '.' : null;
}

function unir(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/** ¿Hay algo escrito? Una ficha con solo `version` no cuenta como llenada. */
export function estaVacia(f: FichaMedica): boolean {
  return (
    !f.tipoSangre &&
    f.alergias.length === 0 &&
    !f.padecimientos.trim() &&
    f.medicamentos.length === 0 &&
    !f.indicaciones.trim() &&
    f.contactos.length === 0 &&
    !f.seguroAseguradora &&
    !f.seguroPoliza &&
    !f.medicoNombre &&
    !f.medicoTelefono
  );
}

/** Por qué no puede editar, en palabras de quien lo lee. */
export function motivoNoEdita(m: FichaMedica['motivoNoEdita']): string | null {
  if (m === 'ES_DOCENTE') return 'La llenan la familia o la dirección. Tú puedes consultarla.';
  if (m === 'SIN_CONSENTIMIENTO_SALUD') {
    return 'Para capturarla aquí, un tutor debe autorizar «Ficha médica» en su portal o firmarla en papel. Mientras tanto, la familia puede llenarla ella misma.';
  }
  return null;
}

export type Borrador = FichaMedicaEntrada;

export function borradorDesde(f: FichaMedica): Borrador {
  return {
    version: f.version,
    tipoSangre: f.tipoSangre,
    alergias: f.alergias.map((a) => ({ ...a })),
    padecimientos: f.padecimientos,
    medicamentos: f.medicamentos.map((m) => ({ ...m })),
    indicaciones: f.indicaciones,
    // Una ficha nueva arranca con un contacto en blanco: es lo único que siempre hace falta.
    contactos: f.contactos.length
      ? f.contactos.map((c) => ({ ...c }))
      : [{ nombre: '', parentesco: '', telefono: '', puedeRecoger: false }],
    seguroAseguradora: f.seguroAseguradora,
    seguroPoliza: f.seguroPoliza,
    medicoNombre: f.medicoNombre,
    medicoTelefono: f.medicoTelefono,
  };
}

/**
 * Lo que se manda: las filas que se dejaron en blanco por completo se quitan
 * (un renglón añadido y no usado no es un error de la familia); las que tienen
 * algo se mandan tal cual para que el servidor diga qué les falta.
 */
export function entradaDesde(b: Borrador): FichaMedicaEntrada {
  // Solo cuentan los campos que se escriben: la gravedad trae un valor por omisión.
  const escrito = (...vs: string[]) => vs.some((v) => v.trim() !== '');
  return {
    ...b,
    alergias: b.alergias.filter((a) => escrito(a.sustancia, a.reaccion)),
    medicamentos: b.medicamentos.filter((m) => escrito(m.nombre, m.dosis, m.horario)),
    contactos: b.contactos.filter((c) => escrito(c.nombre, c.parentesco, c.telefono)),
  };
}
