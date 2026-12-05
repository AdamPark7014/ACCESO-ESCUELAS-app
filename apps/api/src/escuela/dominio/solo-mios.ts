/**
 * «Solo lo mío» para el panel del docente (A-21 / B-21).
 *
 * Un DOCENTE VE más de lo que DA: además de sus cursos, el aula le enseña en
 * lectura los de los grupos donde es titular o coordina (CUENTAS-F1,
 * `DocentesService.cursoIdsDeLectura`). Eso es correcto para el aula, pero el
 * panel de entrada no puede contar con esa vara: «Mis cursos 9» cuando da 5, o
 * «Faltaron hoy 88» cuando sus alumnos son 73.
 *
 * `?mios=1` NO ensancha ni recorta lo que el servidor le deja ver al docente:
 * solo le pide al servidor que, para esa respuesta, cuente lo que da hoy. Quien
 * no es docente no tiene «lo que da» distinto de lo que ve, así que para
 * dirección el parámetro no cambia nada.
 */

/** «?mios=1» y «?mios=true» piden lo propio; cualquier otra cosa, no. */
export function pideSoloMios(valor: unknown): boolean {
  if (valor === true) return true;
  if (typeof valor !== 'string') return false;
  const v = valor.trim().toLowerCase();
  return v === '1' || v === 'true';
}

/**
 * El alcance de aula de un docente, recortado a los cursos que da hoy.
 *
 * Sin `cursoIdsCalificables` (dirección, tutor, alumno) devuelve el mismo
 * alcance: la lista de cursos «que da» solo existe para el DOCENTE.
 */
export function alcanceSoloMio<
  T extends { grupoIds: string[]; cursoIds?: string[]; cursoIdsCalificables?: string[] },
>(alcance: T | undefined, soloMios: boolean): T | undefined {
  if (!soloMios || !alcance?.cursoIdsCalificables) return alcance;
  return { ...alcance, cursoIds: alcance.cursoIdsCalificables };
}
