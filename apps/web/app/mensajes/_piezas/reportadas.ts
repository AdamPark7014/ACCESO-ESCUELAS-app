/**
 * Lo puro de «Conversaciones reportadas»: cómo se lee quién reportó, qué marca lleva un mensaje que alguno de los
 * lados ocultó y qué se le ofrece a cada cuenta.
 */

import type { LadoConversacion } from '@escuela/dominio';
import type { MensajeRevisado, ReporteDeConversacion } from '../../../lib/api-mensajes';

/** El texto fijo de la confirmación antes de abrir una conversación (lo repite el servidor en la bitácora). */
export const AVISO_APERTURA_REGISTRADA = 'Esta apertura queda registrada con tu nombre, la hora y la conversación.';

export const ETIQUETA_DE_LADO: Readonly<Record<LadoConversacion, string>> = Object.freeze({
  DOCENTE: 'maestro o maestra',
  TUTOR: 'familia',
});

/** «Ana Pérez (familia)», «Carlos Ruiz (maestro o maestra)» o «Alerta automática». */
export function quienReporto(r: Pick<ReporteDeConversacion, 'reportadoPor'>): string {
  const { nombre, lado } = r.reportadoPor;
  return lado ? `${nombre} (${ETIQUETA_DE_LADO[lado]})` : nombre;
}

/** Los dos nombres de una conversación, para el título de una tarjeta: «Carlos Ruiz y la familia Pérez». */
export const participantes = (r: Pick<ReporteDeConversacion, 'docente' | 'familia'>): string =>
  `${r.docente.nombre} y ${r.familia.nombre}`;

export const etiquetaDeOrigen = (origen: ReporteDeConversacion['origen']): string =>
  origen === 'ALERTA' ? 'Alerta automática' : 'Reporte de una persona';

/** «Aún no se ha abierto», «Se ha abierto 1 vez», «Se ha abierto 3 veces». */
export function veces(revisiones: number): string {
  if (revisiones <= 0) return 'Aún no se ha abierto';
  return revisiones === 1 ? 'Se ha abierto 1 vez' : `Se ha abierto ${revisiones} veces`;
}

/**
 * Las marcas de un mensaje que alguno de los lados ocultó («Oculto por la maestra», «Oculto por la familia»). La
 * dirección ve todo: estas marcas le dicen qué NO veía alguno de los dos.
 */
export function marcasDeOculto(m: Pick<MensajeRevisado, 'ocultoPorDocente' | 'ocultoPorFamilia'>): string[] {
  const marcas: string[] = [];
  if (m.ocultoPorDocente) marcas.push('Oculto por el maestro o la maestra');
  if (m.ocultoPorFamilia) marcas.push('Oculto por la familia');
  return marcas;
}

export const contarOcultos = (mensajes: readonly Pick<MensajeRevisado, 'ocultoPorDocente' | 'ocultoPorFamilia'>[]): number =>
  mensajes.filter((m) => m.ocultoPorDocente || m.ocultoPorFamilia).length;

/** Solo un reporte abierto deja abrir la conversación: el acceso dura lo que dura el motivo. */
export const sePuedeRevisar = (r: Pick<ReporteDeConversacion, 'estado'>): boolean => r.estado === 'ABIERTO';

/**
 * ¿Se le ofrece esta pantalla a la cuenta? Solo con la capacidad (dirección y rectoría); una dirección sin nivel ni
 * carrera asignados no ve ninguna conversación, y se le dice por qué en lugar de dejarle una lista vacía.
 */
export type AccesoAReportadas = 'SI' | 'NO' | 'SIN_ASIGNAR';

export function accesoAReportadas(
  puede: boolean,
  alcance: 'TODO' | 'RECORTADO' | 'SIN_ASIGNAR' | null | undefined,
): AccesoAReportadas {
  if (!puede) return 'NO';
  return alcance === 'SIN_ASIGNAR' ? 'SIN_ASIGNAR' : 'SI';
}
