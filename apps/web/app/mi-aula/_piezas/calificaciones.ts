import type { EstadoDeMiTarea } from '../../../lib/api';

/**
 * Lo puro de «Mis calificaciones» y de «Mis clases» (A-03): cómo se llama cada estado de una tarea y cómo se
 * saca el promedio general. Las dos pantallas usan la misma cuenta para no contradecirse.
 */

export interface AspectoDeEstado {
  etiqueta: string;
  /** Tono del chip (los de MUI). */
  color: 'success' | 'warning' | 'default' | 'info';
}

export const ASPECTO_DE_ESTADO: Record<EstadoDeMiTarea, AspectoDeEstado> = {
  CALIFICADA: { etiqueta: 'Calificada', color: 'success' },
  POR_CALIFICAR: { etiqueta: 'Entregada · por calificar', color: 'default' },
  DEVUELTA: { etiqueta: 'Devuelta para corregir', color: 'warning' },
  EXENTA: { etiqueta: 'Exenta', color: 'default' },
  SIN_ENTREGAR: { etiqueta: 'Sin entregar · cuenta 0', color: 'warning' },
  CON_PRORROGA: { etiqueta: 'Con prórroga', color: 'info' },
  PENDIENTE: { etiqueta: 'Pendiente', color: 'default' },
};

/** El promedio de las materias que ya tienen nota, a un decimal; `null` si ninguna. Igual que «Mis clases». */
export function promedioDeMaterias(cursos: ReadonlyArray<{ total: number | null }>): number | null {
  const conNota = cursos.filter((c): c is { total: number } => c.total !== null);
  if (conNota.length === 0) return null;
  return Math.round((conNota.reduce((suma, c) => suma + c.total, 0) / conNota.length) * 10) / 10;
}

/** Cuántas tareas hay en cada estado, de todas las materias. */
export function contarPorEstado(
  cursos: ReadonlyArray<{ tareas: ReadonlyArray<{ estado: EstadoDeMiTarea }> }>,
): Record<EstadoDeMiTarea, number> {
  const cuenta: Record<EstadoDeMiTarea, number> = {
    CALIFICADA: 0,
    POR_CALIFICAR: 0,
    DEVUELTA: 0,
    EXENTA: 0,
    SIN_ENTREGAR: 0,
    CON_PRORROGA: 0,
    PENDIENTE: 0,
  };
  for (const c of cursos) for (const t of c.tareas) cuenta[t.estado] += 1;
  return cuenta;
}

/** A la tarea exacta, en el aula: la pantalla de la tarea ya sabe leer `curso` y `tarea` de la dirección. */
export const enlaceDeTarea = (cursoId: string, tareaId: string): string =>
  `/aula?curso=${encodeURIComponent(cursoId)}&tarea=${encodeURIComponent(tareaId)}`;
