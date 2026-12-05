/**
 * Un alumno solo puede estar en un grupo de SU nivel (B-17).
 *
 * El recorrido del 05-12-2026 movió a un alumno de primaria a un grupo de
 * UNIVERSIDAD y el servidor contestó 200: desde ese momento recibía las tareas,
 * los cargos y el pase de lista de otro nivel. Dominio puro, para poder
 * probarlo sin base de datos; el servicio lo llama con el nivel del alumno
 * (el que va a quedar, si el mismo PATCH también lo cambia) y el del grupo.
 */

/** Los niveles tal como los guarda el esquema (`NivelEscolar`). */
export type NivelDeEscuela = 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA' | 'UNIVERSIDAD';

const ETIQUETA: Record<NivelDeEscuela, string> = {
  PREESCOLAR: 'preescolar',
  PRIMARIA: 'primaria',
  SECUNDARIA: 'secundaria',
  PREPARATORIA: 'preparatoria',
  UNIVERSIDAD: 'universidad',
};

const legible = (n: string) => ETIQUETA[n as NivelDeEscuela] ?? n.toLowerCase();

/** ¿Cabe este alumno en este grupo? Mismo nivel, ni más ni menos. */
export function grupoAdmiteAlNivel(nivelDelAlumno: string, nivelDelGrupo: string): boolean {
  return nivelDelAlumno === nivelDelGrupo;
}

/** Lo que se le dice a quien intenta el cambio. */
export function mensajeGrupoDeOtroNivel(p: {
  grupo: string;
  nivelDelGrupo: string;
  nivelDelAlumno: string;
}): string {
  return (
    `El grupo «${p.grupo}» es de ${legible(p.nivelDelGrupo)} y el alumno es de ${legible(p.nivelDelAlumno)}. ` +
    'Elige un grupo de su mismo nivel, o cambia primero el nivel del alumno.'
  );
}
