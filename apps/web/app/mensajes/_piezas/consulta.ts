/**
 * Lo que dice la dirección de `/mensajes`, y cómo se arma una.
 *
 * Los avisos de la campana abren el registro exacto, así que la pantalla vive en la URL:
 *
 *  · `?pestana=comunicados&comunicado=<id>` abre ese comunicado;
 *  · `?c=<conversacionId>` abre esa conversación;
 *  · `?para=<contraparteId>` abre el borrador de una conversación que aún no existe (se crea al mandar el
 *    primer mensaje).
 *
 * Todo lo que entra por la URL es dato de quien la escribió: un id solo se acepta si parece un id.
 */

export type Pestana = 'mensajes' | 'comunicados';

export interface ConsultaDeMensajes {
  pestana: Pestana | null;
  conversacionId: string | null;
  contactoId: string | null;
  comunicadoId: string | null;
}

export const RUTA_MENSAJES = '/mensajes';
export const RUTA_NUEVO_COMUNICADO = '/mensajes/nuevo-comunicado';
export const RUTA_REPORTADAS = '/mensajes/reportadas';

/** Un id de la base (cuid o uuid): letras, números, guion y guion bajo, sin pasar de 64. */
const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;

const limpiarId = (v: string | null | undefined): string | null => (v && ID_VALIDO.test(v) ? v : null);

export function leerConsulta(params: { get(nombre: string): string | null } | null | undefined): ConsultaDeMensajes {
  const p = params?.get('pestana');
  return {
    pestana: p === 'mensajes' || p === 'comunicados' ? p : null,
    conversacionId: limpiarId(params?.get('c')),
    contactoId: limpiarId(params?.get('para')),
    comunicadoId: limpiarId(params?.get('comunicado')),
  };
}

/** La dirección de `/mensajes` con lo que se pida. Un id que no parece id se omite. */
export function armarHref(c: Partial<ConsultaDeMensajes> = {}): string {
  const q = new URLSearchParams();
  if (c.pestana) q.set('pestana', c.pestana);
  const conv = limpiarId(c.conversacionId);
  const para = limpiarId(c.contactoId);
  const com = limpiarId(c.comunicadoId);
  if (conv) q.set('c', conv);
  else if (para) q.set('para', para);
  if (com) q.set('comunicado', com);
  const s = q.toString();
  return s ? `${RUTA_MENSAJES}?${s}` : RUTA_MENSAJES;
}

export const enlaceDeConversacion = (conversacionId: string): string => armarHref({ conversacionId });

export const enlaceDeComunicado = (comunicadoId: string): string =>
  armarHref({ pestana: 'comunicados', comunicadoId });

/** El detalle de acuses de un comunicado que yo mandé. */
export const enlaceDeAcuses = (comunicadoId: string): string =>
  `${RUTA_MENSAJES}/comunicados/${encodeURIComponent(comunicadoId)}`;

/**
 * Qué pestaña se enseña. Manda la URL si apunta a una que esta cuenta tiene; si la URL trae un registro, la
 * pestaña de ese registro; si no, la primera.
 */
export function pestanaActiva(c: ConsultaDeMensajes, disponibles: readonly Pestana[]): Pestana | null {
  if (disponibles.length === 0) return null;
  if (c.pestana && disponibles.includes(c.pestana)) return c.pestana;
  if ((c.conversacionId || c.contactoId) && disponibles.includes('mensajes')) return 'mensajes';
  if (c.comunicadoId && disponibles.includes('comunicados')) return 'comunicados';
  return disponibles[0];
}
