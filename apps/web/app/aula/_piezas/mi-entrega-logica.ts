import type { IntentoDeEntrega, IntentosDelAlumno } from '../../../lib/api';

/**
 * Lo que el alumno ve de SU entrega en una tarea (A-03): estado, a tiempo o tarde, y qué intento explica
 * la rúbrica. Es lógica pura para poder probarla sin montar la pantalla.
 *
 * Lo publicado es lo único que llega: la API (`EntregasService.listar`) no manda la nota ni el comentario
 * en borrador al alumno, y aquí no se reconstruye lo que no vino.
 */

export type ClaveDeEstado =
  | 'EN_PAPEL'
  | 'EXENTA'
  | 'SIN_ENTREGAR'
  | 'DEVUELTA'
  | 'CALIFICADA'
  | 'ENTREGADA';

export interface EstadoDeMiEntrega {
  clave: ClaveDeEstado;
  /** Lo que dice el chip. */
  etiqueta: string;
  /** El color del chip: éxito = ya tiene nota, aviso = hay algo que hacer, neutro = a la espera. */
  tono: 'exito' | 'aviso' | 'neutro';
}

/** Lo que de la entrega «que cuenta» (`Entrega`) llega al alumno. */
export interface EntregaPublicada {
  calificacion: number | null;
  observacion?: string | null;
  exenta?: boolean;
}

export function estadoDeMiEntrega(datos: {
  tipoEntrega: string;
  intentos: IntentoDeEntrega[];
  entrega?: EntregaPublicada | null;
}): EstadoDeMiEntrega {
  const { tipoEntrega, intentos, entrega } = datos;
  const ultimo = intentos[intentos.length - 1];
  if (entrega?.exenta) return { clave: 'EXENTA', etiqueta: 'Exenta', tono: 'neutro' };
  // Un intento devuelto manda sobre una nota vieja: lo que hay que hacer es corregir.
  if (ultimo?.estado === 'DEVUELTO') {
    return { clave: 'DEVUELTA', etiqueta: 'Devuelta para corregir', tono: 'aviso' };
  }
  if (entrega && entrega.calificacion !== null) {
    return { clave: 'CALIFICADA', etiqueta: 'Calificada', tono: 'exito' };
  }
  if (intentos.length > 0) {
    return { clave: 'ENTREGADA', etiqueta: 'Entregada · por calificar', tono: 'neutro' };
  }
  if (tipoEntrega === 'PAPEL') {
    return { clave: 'EN_PAPEL', etiqueta: 'Se entrega en clase', tono: 'neutro' };
  }
  return { clave: 'SIN_ENTREGAR', etiqueta: 'Sin entregar', tono: 'aviso' };
}

/**
 * El intento que explica la rúbrica: el último que trae niveles elegidos. Con varios intentos calificados la
 * rúbrica que se enseña es la del más reciente, que es la que el maestro acaba de llenar.
 */
export function intentoDeLaRubrica(intentos: IntentoDeEntrega[]): IntentoDeEntrega | null {
  for (let i = intentos.length - 1; i >= 0; i--) {
    if (intentos[i]!.evaluaciones.some((e) => e.nivelId !== null)) return intentos[i]!;
  }
  return null;
}

/** Los intentos del más nuevo al más viejo: lo último que mandó va arriba. */
export function intentosRecientesPrimero(intentos: IntentoDeEntrega[]): IntentoDeEntrega[] {
  return [...intentos].sort((a, b) => b.numero - a.numero);
}

/** Por qué ya no puede mandar otro intento, dicho en cristiano. */
export function motivoSinEntrega(puede: IntentosDelAlumno['puede']): string | null {
  if (puede === null) return 'Esta tarea se entrega en clase, en papel.';
  if (puede.permitido) return null;
  const MOTIVO: Record<string, string> = {
    CERRADA: 'La tarea ya cerró y no se aceptan más entregas.',
    SIN_INTENTOS: 'Ya usaste todos tus intentos.',
    AUN_NO_ABRE: 'La tarea todavía no abre.',
  };
  return MOTIVO[puede.motivo] ?? puede.motivo;
}
