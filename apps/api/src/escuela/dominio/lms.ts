/** Suma de puntos máximos de los criterios de una rúbrica. */
export function puntosMaximosRubrica(criterios: { maxPuntos: number }[]): number {
  return criterios.reduce((suma, c) => suma + (Number.isFinite(c.maxPuntos) ? c.maxPuntos : 0), 0);
}

export type VeredictoEntregaTutor =
  | { ok: true }
  | { ok: false; codigo: 'TUTOR_SIN_EXPEDIENTE' | 'ALUMNO_NO_VINCULADO' };

/**
 * Un TUTOR solo puede entregar por alumnos vinculados en RelacionTutorAlumno.
 * Otros roles no pasan por este filtro (el controller decide quién puede llamar).
 */
export function tutorPuedeEntregar(opts: {
  rol: string;
  tutorId: string | null | undefined;
  relacionExiste: boolean;
}): VeredictoEntregaTutor {
  if (opts.rol !== 'TUTOR') return { ok: true };
  if (!opts.tutorId) return { ok: false, codigo: 'TUTOR_SIN_EXPEDIENTE' };
  if (!opts.relacionExiste) return { ok: false, codigo: 'ALUMNO_NO_VINCULADO' };
  return { ok: true };
}
