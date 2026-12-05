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

/**
 * Las cifras de arriba de «Mis calificaciones» son botones: cada una deja a la vista solo las tareas que cuenta.
 * `TODAS` es sin filtro.
 */
export type FiltroDeTareas = 'TODAS' | 'CALIFICADA' | 'POR_CALIFICAR' | 'SIN_ENTREGAR';

/** Cómo se dice el filtro en una frase («Mostrando solo las tareas …»). */
export const FRASE_DE_FILTRO: Record<Exclude<FiltroDeTareas, 'TODAS'>, string> = {
  CALIFICADA: 'calificadas',
  POR_CALIFICAR: 'entregadas por calificar o devueltas',
  SIN_ENTREGAR: 'sin entregar',
};

/**
 * Qué estados cuenta cada filtro. Es la MISMA suma que la cifra de arriba (`contarPorEstado`): «Por calificar»
 * incluye las devueltas para corregir, que también esperan al maestro o al alumno. Así el número y la lista que
 * abre nunca dicen cosas distintas.
 */
export function coincideConFiltro(estado: EstadoDeMiTarea, filtro: FiltroDeTareas): boolean {
  switch (filtro) {
    case 'TODAS':
      return true;
    case 'CALIFICADA':
      return estado === 'CALIFICADA';
    case 'POR_CALIFICAR':
      return estado === 'POR_CALIFICAR' || estado === 'DEVUELTA';
    case 'SIN_ENTREGAR':
      return estado === 'SIN_ENTREGAR';
  }
}

/** A la tarea exacta, en el aula: la pantalla de la tarea ya sabe leer `curso` y `tarea` de la dirección. */
export const enlaceDeTarea = (cursoId: string, tareaId: string): string =>
  `/aula?curso=${encodeURIComponent(cursoId)}&tarea=${encodeURIComponent(tareaId)}`;
