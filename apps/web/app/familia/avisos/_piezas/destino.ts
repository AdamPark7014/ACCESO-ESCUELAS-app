import type { Notificacion } from '@escuela/dominio';
import { enlaceDeComunicado, enlaceDeConversacion } from '../../../mensajes/_piezas/consulta';

/**
 * A dónde lleva un aviso académico (A-01).
 *
 * El servidor manda `destino` con los ids exactos —la tarea, el alumno, la
 * boleta—, y aquí se vuelven la dirección de la pantalla que ya los abre. Cada
 * aviso apunta a SU registro, no a una lista: «Calificación nueva» no debe
 * dejar a la familia buscando entre las materias de todos sus hijos.
 *
 * Solo se arman direcciones que la pantalla de destino sabe leer:
 *  · `/aula?curso=…&tarea=…` abre la tarea (y, bajo ella, el hilo con el maestro);
 *  · `/alumnos/<id>#como-va` abre el expediente del hijo en sus calificaciones
 *    por materia con lo que dijo el maestro (el aula no enseña la nota a la familia);
 *  · `/boletas?boleta=<id>` abre esa boleta;
 *  · `/mensajes?pestana=comunicados&comunicado=<id>` abre ese comunicado (familia y alumno);
 *  · `/mensajes?c=<conversacionId>` abre esa conversación (solo la familia: el alumno no mensajea).
 */
export interface EnlaceDeAviso {
  href: string;
  /** El botón: dice a qué se va, no «Ver más». */
  etiqueta: string;
}

export function enlaceDeAviso(aviso: Pick<Notificacion, 'destino'>): EnlaceDeAviso | null {
  const d = aviso.destino;
  if (!d) return null;
  switch (d.tipo) {
    case 'TAREA':
      return {
        href: `/aula?curso=${encodeURIComponent(d.cursoId)}&tarea=${encodeURIComponent(d.tareaId)}`,
        etiqueta: d.mensaje ? 'Leer el mensaje' : 'Ver la tarea',
      };
    case 'CALIFICACION':
      return {
        href: `/alumnos/${encodeURIComponent(d.alumnoId)}#como-va`,
        etiqueta: 'Ver la calificación',
      };
    case 'BOLETA':
      return {
        href: `/boletas?boleta=${encodeURIComponent(d.boletaId)}`,
        etiqueta: 'Abrir la boleta',
      };
    // Comunicados y mensajes directos (05-12-2026): cada aviso abre SU registro dentro de «Mensajes».
    case 'COMUNICADO':
      return { href: enlaceDeComunicado(d.comunicadoId), etiqueta: 'Leer el comunicado' };
    case 'CONVERSACION':
      return { href: enlaceDeConversacion(d.conversacionId), etiqueta: 'Abrir la conversación' };
    default:
      return null;
  }
}

/** ¿Es el mensaje privado del maestro? Tiene tipo TAREA (no hay tipo propio) pero no es una tarea. */
export function esMensajeDelMaestro(aviso: Pick<Notificacion, 'destino'>): boolean {
  return aviso.destino?.tipo === 'TAREA' && aviso.destino.mensaje;
}

/**
 * A dónde lleva un aviso en «Mis avisos» del **alumno** (A-01, mitad del alumno). Lo mismo que
 * `enlaceDeAviso`, pero a las pantallas del alumno: el aula le enseña SU entrega y SU nota (no el expediente
 * `/alumnos/<id>` de la familia), y la boleta abre la suya.
 *
 *  · tarea nueva  → `/aula?curso=…&tarea=…` (su entrega, la rúbrica y los mensajes con el maestro);
 *  · calificación → la misma tarea, que ahora trae la nota y lo que escribió el maestro;
 *  · boleta       → `/boletas?boleta=<id>`.
 */
export function enlaceDeAvisoAlumno(aviso: Pick<Notificacion, 'destino'>): EnlaceDeAviso | null {
  const d = aviso.destino;
  if (!d) return null;
  switch (d.tipo) {
    case 'TAREA':
      return {
        href: `/aula?curso=${encodeURIComponent(d.cursoId)}&tarea=${encodeURIComponent(d.tareaId)}`,
        etiqueta: d.mensaje ? 'Leer el mensaje' : 'Ver la tarea',
      };
    case 'CALIFICACION':
      return {
        href: `/aula?curso=${encodeURIComponent(d.cursoId)}&tarea=${encodeURIComponent(d.tareaId)}`,
        etiqueta: 'Ver mi calificación',
      };
    case 'BOLETA':
      return {
        href: `/boletas?boleta=${encodeURIComponent(d.boletaId)}`,
        etiqueta: 'Abrir mi boleta',
      };
    // El alumno con cuenta recibe comunicados (no mensajes directos: esos son del maestro y la familia).
    case 'COMUNICADO':
      return { href: enlaceDeComunicado(d.comunicadoId), etiqueta: 'Leer el comunicado' };
    default:
      return null;
  }
}
