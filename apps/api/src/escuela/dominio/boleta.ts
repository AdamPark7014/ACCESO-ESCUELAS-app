/** Fila de calificación lista para congelar en una boleta. */
export interface CalificacionParaSnapshot {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario?: string;
}

/** Snapshot de boleta. No afirma formato SEP. */
export interface EntradaSnapshotBoleta {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario: string;
}

export function armarSnapshot(
  calificaciones: CalificacionParaSnapshot[],
): EntradaSnapshotBoleta[] {
  return calificaciones.map((c) => ({
    cursoId: c.cursoId,
    cursoNombre: c.cursoNombre,
    valor: c.valor,
    comentario: c.comentario ?? '',
  }));
}

/** El tutor solo ve boletas ya publicadas. */
export function boletasVisiblesParaTutor<T extends { publicada: boolean }>(
  boletas: T[],
): T[] {
  return boletas.filter((b) => b.publicada);
}
