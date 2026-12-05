/**
 * El motivo de un justificante: una categoría de lista cerrada y, aparte, una nota reservada opcional.
 *
 * Decisión de Adam (05-12-2026, e). El motivo que se tecleaba era texto libre y casi siempre es un dato de salud de un
 * menor («varicela», «cita con el psiquiatra»). Ese texto viajaba a la bitácora, al expediente, a la lista de
 * inasistencia y a todo el que abre el justificante. Ahora:
 *
 * - **La categoría** (`ENFERMEDAD`, `CITA_MEDICA`, `OTRO`) es lo que ve todo el que ve el expediente. Dice por qué faltó
 *   sin decir qué tiene.
 * - **La nota reservada** es opcional (obligatoria si la categoría es `OTRO`: sin ella el justificante no dice nada).
 *   La leen quien revisa el justificante y la familia; no entra en la bitácora ni en los avisos.
 *
 * Aquí vive lo que la API y los formularios comparten, para que nadie vuelva a repetir los topes ni los textos.
 */

import { CATEGORIAS_JUSTIFICANTE, type CategoriaJustificante } from './enums';

/** Lo que cabe en la nota reservada (y en el motivo de los clientes viejos). */
export const NOTA_JUSTIFICANTE_MAX = 300;

/** Cómo se llama cada categoría ante la familia, la ventanilla y el expediente. Es también lo que guarda `motivo`. */
export const ETIQUETAS_CATEGORIA_JUSTIFICANTE: Readonly<Record<CategoriaJustificante, string>> = {
  ENFERMEDAD: 'Enfermedad',
  CITA_MEDICA: 'Cita médica',
  OTRO: 'Otro motivo',
};

/** La ayuda de cada categoría, para el que elige y no sabe cuál es la suya. */
export const AYUDAS_CATEGORIA_JUSTIFICANTE: Readonly<Record<CategoriaJustificante, string>> = {
  ENFERMEDAD: 'Gripa, fiebre, incapacidad médica…',
  CITA_MEDICA: 'Consulta, estudios o terapia con cita.',
  OTRO: 'Viaje, asunto o duelo familiar… Cuéntalo en la nota.',
};

export function esCategoriaDeJustificante(valor: unknown): valor is CategoriaJustificante {
  return typeof valor === 'string' && (CATEGORIAS_JUSTIFICANTE as readonly string[]).includes(valor);
}

/** «Enfermedad», «Cita médica» u «Otro motivo». Una categoría que no se conoce se lee como «Otro motivo». */
export function etiquetaDeCategoriaDeJustificante(categoria: string | null | undefined): string {
  return esCategoriaDeJustificante(categoria) ? ETIQUETAS_CATEGORIA_JUSTIFICANTE[categoria] : ETIQUETAS_CATEGORIA_JUSTIFICANTE.OTRO;
}

export type ErrorDeMotivoDeJustificante = 'MOTIVO_REQUERIDO' | 'CATEGORIA_INVALIDA' | 'NOTA_REQUERIDA' | 'NOTA_MUY_LARGA';

export type MotivoDeJustificante =
  | { ok: true; categoria: CategoriaJustificante; nota: string | null }
  | { ok: false; error: ErrorDeMotivoDeJustificante; mensaje: string };

/**
 * Lo que llega de un formulario o de la API, ya limpio.
 *
 * `motivo` es el campo de antes (texto libre) y solo se acepta si no llega categoría: un cliente que no se ha
 * actualizado sigue funcionando, y su texto pasa a la nota reservada con la categoría `OTRO`. Cuando llegan las dos
 * cosas, manda la categoría y `motivo` se ignora.
 */
export function motivoDeJustificante(entrada: {
  categoria?: unknown;
  nota?: unknown;
  motivo?: unknown;
}): MotivoDeJustificante {
  const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const hayCategoria = entrada.categoria !== undefined && entrada.categoria !== null && entrada.categoria !== '';

  if (!hayCategoria) {
    const legado = texto(entrada.motivo);
    if (legado.length === 0 && texto(entrada.nota).length === 0) {
      return {
        ok: false,
        error: 'MOTIVO_REQUERIDO',
        mensaje: 'Elige por qué faltó: enfermedad, cita médica u otro motivo.',
      };
    }
    const nota = legado || texto(entrada.nota);
    if (nota.length > NOTA_JUSTIFICANTE_MAX) {
      return { ok: false, error: 'NOTA_MUY_LARGA', mensaje: `La nota no puede pasar de ${NOTA_JUSTIFICANTE_MAX} caracteres.` };
    }
    return { ok: true, categoria: 'OTRO', nota };
  }

  if (!esCategoriaDeJustificante(entrada.categoria)) {
    return {
      ok: false,
      error: 'CATEGORIA_INVALIDA',
      mensaje: 'El motivo es enfermedad, cita médica u otro motivo.',
    };
  }
  const nota = texto(entrada.nota);
  if (nota.length > NOTA_JUSTIFICANTE_MAX) {
    return { ok: false, error: 'NOTA_MUY_LARGA', mensaje: `La nota no puede pasar de ${NOTA_JUSTIFICANTE_MAX} caracteres.` };
  }
  if (entrada.categoria === 'OTRO' && nota.length === 0) {
    return {
      ok: false,
      error: 'NOTA_REQUERIDA',
      mensaje: 'Con «Otro motivo» cuenta en la nota qué pasó: sin ella nadie sabrá dentro de seis meses por qué faltó.',
    };
  }
  return { ok: true, categoria: entrada.categoria, nota: nota.length > 0 ? nota : null };
}
