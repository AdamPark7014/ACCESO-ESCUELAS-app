import type { Notificacion } from '@escuela/dominio';

/**
 * A dónde lleva un aviso.
 *
 * Solo accesos (11-12-2026): las pantallas a las que llevaban los avisos académicos (tarea, calificación,
 * boleta, comunicado y conversación) quedaron guardadas en la etiqueta `plataforma-completa-2026-12`. Los avisos
 * de entrada y salida se leen completos en «Mis avisos» y no llevan a otra pantalla, así que aquí no se arma
 * ningún enlace. Cuando vuelvan esos módulos, vuelven sus enlaces.
 */
export interface EnlaceDeAviso {
  href: string;
  /** El botón: dice a qué se va, no «Ver más». */
  etiqueta: string;
}

export function enlaceDeAviso(_aviso: Pick<Notificacion, 'destino'>): EnlaceDeAviso | null {
  return null;
}

/** ¿Es el mensaje privado del maestro? Sin aula no hay mensajes del maestro. */
export function esMensajeDelMaestro(_aviso: Pick<Notificacion, 'destino'>): boolean {
  return false;
}

/** Lo mismo para «Mis avisos» del alumno. */
export function enlaceDeAvisoAlumno(_aviso: Pick<Notificacion, 'destino'>): EnlaceDeAviso | null {
  return null;
}
