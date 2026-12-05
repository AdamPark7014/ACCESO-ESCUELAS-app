/**
 * Los avisos académicos a la familia: tarea nueva, calificación, boleta y
 * mensaje privado del maestro.
 *
 * Dominio puro: sin Prisma y sin Nest. Aquí vive lo que se puede probar sin
 * base de datos —qué dice cada aviso, con qué llave de idempotencia sale y
 * cuándo un cambio de nota merece un aviso nuevo—. Quién lo encola y a qué
 * tutores les toca lo resuelve `avisos/avisos-academicos.service.ts`.
 *
 * ── Qué NO lleva un aviso ──────────────────────────────────────────────────
 * Ni la calificación ni el texto del comentario o del mensaje. El aviso puede
 * salir por correo (el tutor lo elige en sus preferencias) y lo que cuenta
 * como dato del menor se lee en el portal, con sesión. Es la misma regla de
 * `avisoParaFamilia` (conducta): el aviso dice QUE hay algo y dónde leerlo.
 */

/** Un título cabe en una línea de la lista de avisos y en el asunto de un correo. */
const MAX_TITULO = 90;
/** El cuerpo es una o dos frases; el detalle vive en el portal. */
const MAX_CUERPO = 280;

/** Una sola línea, sin espacios repetidos y con «…» si hubo que cortar. */
export function recortar(texto: string, max: number): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  if (limpio.length <= max) return limpio;
  return `${limpio.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** «Ana María López» → «Ana». El aviso nombra al menor por su nombre de pila. */
export function nombreDePila(nombre: string | null | undefined): string {
  return (nombre ?? '').trim().split(/\s+/)[0] || 'tu hijo';
}

/** «Ana», «Ana y Luis», «Ana, Luis y Mía». Sin repetidos. */
export function listaDeNombres(nombres: string[]): string {
  const unicos = [...new Set(nombres.map(nombreDePila))];
  if (unicos.length <= 1) return unicos[0] ?? 'tu hijo';
  return `${unicos.slice(0, -1).join(', ')} y ${unicos[unicos.length - 1]}`;
}

function fin(titulo: string, cuerpo: string): { titulo: string; cuerpo: string } {
  return { titulo: recortar(titulo, MAX_TITULO), cuerpo: recortar(cuerpo, MAX_CUERPO) };
}

// ── Llaves de idempotencia ───────────────────────────────────────────────────
//
// Únicas por inquilino (índice `(tenantId, claveUnica)` de `Notificacion`).
// Cada una dice QUÉ cuenta como «el mismo aviso»: un reintento del productor o
// un doble clic del maestro cae en la misma llave y no duplica; un hecho nuevo
// (una calificación corregida) cae en otra.

/** Una por tutor y tarea: si el tutor tiene dos hijos en el grupo, es un solo aviso. */
export const claveAvisoTarea = (tareaId: string, tutorId: string) => `tarea:${tareaId}:${tutorId}`;

/**
 * Una por entrega **y versión de la nota**. La versión es el instante en que
 * se calificó (`Entrega.calificadaEn`): volver a calificar lo mueve y genera
 * un aviso nuevo; reintentar el envío de la misma calificación no.
 */
export const claveAvisoCalificacion = (entregaId: string, version: Date, tutorId: string) =>
  `calificacion:${entregaId}:${version.getTime()}:${tutorId}`;

/** Una por boleta (alumno + ciclo + periodo): republicarla no vuelve a avisar. */
export const claveAvisoBoleta = (boletaId: string, tutorId: string) => `boleta:${boletaId}:${tutorId}`;

/** Una por mensaje del maestro: dos mensajes son dos avisos, un reintento no. */
export const claveAvisoMensaje = (comentarioId: string, tutorId: string) =>
  `mensaje-privado:${comentarioId}:${tutorId}`;

/**
 * El «tutor» de las llaves de arriba cuando el aviso es para la cuenta de un alumno (A-01, mitad del
 * alumno). Las cuatro llaves siguen teniendo la misma forma —`refDeAviso` las lee igual— y la del alumno
 * nunca choca con la de su familia: un cuid no empieza con `alumno-`.
 */
export const destinatarioAlumno = (alumnoId: string) => `alumno-${alumnoId}`;

/** A qué registro apunta un aviso académico, leído de su llave de idempotencia. */
export type RefAviso =
  | { tipo: 'TAREA'; id: string }
  | { tipo: 'MENSAJE'; id: string }
  | { tipo: 'CALIFICACION'; id: string }
  | { tipo: 'BOLETA'; id: string };

/**
 * La inversa de las cuatro llaves de arriba: de `tarea:<id>:<tutor>` a «es la
 * tarea <id>». Sirve para que «Mis avisos» abra el registro exacto sin una
 * columna nueva (A-01): la llave ya lo lleva. Cualquier otra llave —conducta,
 * inasistencia, digest— no es de este productor y devuelve `null`.
 */
export function refDeAviso(claveUnica: string | null | undefined): RefAviso | null {
  const partes = (claveUnica ?? '').split(':');
  const [prefijo, id] = partes;
  if (!id) return null;
  switch (prefijo) {
    case 'tarea':
      return partes.length === 3 ? { tipo: 'TAREA', id } : null;
    case 'mensaje-privado':
      return partes.length === 3 ? { tipo: 'MENSAJE', id } : null;
    case 'calificacion':
      return partes.length === 4 ? { tipo: 'CALIFICACION', id } : null;
    case 'boleta':
      return partes.length === 3 ? { tipo: 'BOLETA', id } : null;
    default:
      return null;
  }
}

// ── Tarea nueva ──────────────────────────────────────────────────────────────

export function avisoTareaNueva(p: {
  /** Los hijos de este tutor que están en el grupo de la tarea. */
  alumnos: string[];
  curso: string;
  tarea: string;
  venceEn: Date | null;
  /** Zona del colegio: «vence el 12 de diciembre» es el día de México, no el de Greenwich. */
  zona: string;
}): { titulo: string; cuerpo: string } {
  const quienes = listaDeNombres(p.alumnos);
  const verbo = new Set(p.alumnos.map(nombreDePila)).size > 1 ? 'tienen' : 'tiene';
  const vence = p.venceEn
    ? ` Vence el ${new Intl.DateTimeFormat('es-MX', { timeZone: p.zona, day: 'numeric', month: 'long' }).format(p.venceEn)}.`
    : '';
  return fin(
    `Tarea nueva en ${p.curso}`,
    `${quienes} ${verbo} una tarea nueva: «${p.tarea}».${vence} Revísala en el portal.`,
  );
}

// ── Calificación ─────────────────────────────────────────────────────────────

/** Lo que la familia ve hoy de una entrega. Lo único que se compara para saber si algo cambió. */
export type VistaEntrega = { calificacion: number | null; observacion: string | null };

/** La familia no veía nada (o no se sabe): cualquier nota o comentario es novedad. */
export const VISTA_VACIA: VistaEntrega = { calificacion: null, observacion: null };

function texto(v: string | null | undefined): string {
  return (v ?? '').trim();
}

/**
 * ¿Qué hay de nuevo para la familia entre lo que veía y lo que ve ahora?
 *
 * - `NOTA`: la calificación cambió y hay una. Cubre la primera nota y también
 *   la corregida (80 → 90 avisa; 90 → 90 no).
 * - `COMENTARIO`: la nota es la misma pero la retroalimentación cambió, o es
 *   una tarea devuelta con comentario y todavía sin nota.
 * - `null`: nada que avisar. Borrar la nota (o dejarla igual) no es una
 *   novedad: no se le avisa a nadie de que desapareció algo.
 */
export function novedadDeCalificacion(
  antes: VistaEntrega,
  ahora: VistaEntrega,
): 'NOTA' | 'COMENTARIO' | null {
  if (ahora.calificacion !== null && ahora.calificacion !== antes.calificacion) return 'NOTA';
  if (texto(ahora.observacion) !== '' && texto(ahora.observacion) !== texto(antes.observacion)) {
    return 'COMENTARIO';
  }
  return null;
}

export function avisoCalificacion(p: {
  novedad: 'NOTA' | 'COMENTARIO';
  alumno: string;
  curso: string;
  tarea: string;
}): { titulo: string; cuerpo: string } {
  const pila = nombreDePila(p.alumno);
  if (p.novedad === 'NOTA') {
    return fin(
      `Calificación nueva en ${p.curso}`,
      `${pila} tiene una calificación nueva en «${p.tarea}». Entra al portal para verla.`,
    );
  }
  return fin(
    `Comentario del maestro en ${p.curso}`,
    `El maestro dejó un comentario sobre «${p.tarea}» de ${pila}. Entra al portal para leerlo.`,
  );
}

// ── Boleta ───────────────────────────────────────────────────────────────────

export function avisoBoleta(p: { alumno: string; periodo: string }): { titulo: string; cuerpo: string } {
  const pila = nombreDePila(p.alumno);
  return fin(
    `Boleta de ${pila} disponible`,
    `Ya está publicada la boleta de ${pila} del periodo «${p.periodo}». Entra al portal para consultarla.`,
  );
}

// ── Mensaje privado del maestro ──────────────────────────────────────────────

export function avisoMensajeDelMaestro(p: {
  alumno: string;
  tarea: string;
  /** Nombre de quien escribió; sin él, «El maestro». */
  autor: string | null;
}): { titulo: string; cuerpo: string } {
  const pila = nombreDePila(p.alumno);
  const autor = texto(p.autor) || 'El maestro';
  return fin(
    `Mensaje del maestro sobre ${pila}`,
    `${autor} escribió sobre la tarea «${p.tarea}» de ${pila}. Léelo y responde en el portal.`,
  );
}

// ── Lo mismo, dicho al alumno ────────────────────────────────────────────────
//
// La cuenta del alumno recibe los mismos hechos que su familia (tarea nueva, calificación, boleta,
// mensaje del maestro) en segunda persona. Tampoco lleva la nota ni el texto: dice que hay algo y dónde.

export function avisoTareaNuevaAlumno(p: {
  curso: string;
  tarea: string;
  venceEn: Date | null;
  zona: string;
}): { titulo: string; cuerpo: string } {
  const vence = p.venceEn
    ? ` Vence el ${new Intl.DateTimeFormat('es-MX', { timeZone: p.zona, day: 'numeric', month: 'long' }).format(p.venceEn)}.`
    : '';
  return fin(`Tarea nueva en ${p.curso}`, `Tienes una tarea nueva: «${p.tarea}».${vence} Ábrela para verla.`);
}

export function avisoCalificacionAlumno(p: {
  novedad: 'NOTA' | 'COMENTARIO';
  curso: string;
  tarea: string;
}): { titulo: string; cuerpo: string } {
  if (p.novedad === 'NOTA') {
    return fin(
      `Calificación nueva en ${p.curso}`,
      `Ya tienes calificación en «${p.tarea}». Ábrela para verla.`,
    );
  }
  return fin(
    `Comentario del maestro en ${p.curso}`,
    `El maestro dejó un comentario sobre tu tarea «${p.tarea}». Ábrela para leerlo.`,
  );
}

export function avisoBoletaAlumno(p: { periodo: string }): { titulo: string; cuerpo: string } {
  return fin(
    'Tu boleta ya está disponible',
    `Ya está publicada tu boleta del periodo «${p.periodo}». Ábrela para consultarla.`,
  );
}

export function avisoMensajeDelMaestroAlumno(p: {
  tarea: string;
  autor: string | null;
}): { titulo: string; cuerpo: string } {
  const autor = texto(p.autor) || 'El maestro';
  return fin(
    'Mensaje del maestro',
    `${autor} te escribió sobre la tarea «${p.tarea}». Léelo y responde en tu aula.`,
  );
}
