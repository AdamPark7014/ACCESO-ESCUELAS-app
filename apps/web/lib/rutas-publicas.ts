/**
 * Las pantallas que se abren SIN sesión: elegir contraseña con una invitación,
 * pedir un enlace de recuperación y restablecer con él.
 *
 * `SesionGuard` no les pide entrar y `Chasis` no les pinta el menú: quien llega
 * aquí todavía no es nadie para el panel. Se decide por la ruta, no por un
 * parámetro, para que un enlace pegado a medias nunca muestre el menú de otro.
 */
export const RUTAS_PUBLICAS = ['/bienvenida', '/olvide', '/restablecer'] as const;

export function esRutaPublica(ruta: string | null | undefined): boolean {
  if (!ruta) return false;
  const limpia = ruta.length > 1 ? ruta.replace(/\/+$/, '') : ruta;
  return (RUTAS_PUBLICAS as readonly string[]).includes(limpia);
}

/**
 * El token del enlace. El correo lo pone en el fragmento (`/bienvenida#token=…`), que no viaja
 * al servidor ni en el Referer; también se acepta `?token=…` porque así lo escribe quien pega
 * el enlace a mano. Se lee una vez y la barra de direcciones se limpia: el token no se queda
 * en el historial ni en una captura de pantalla.
 */
export function leerTokenDelEnlace(url: { hash: string; search: string }): string | null {
  const desdeFragmento = new URLSearchParams(url.hash.replace(/^#/, '')).get('token');
  const desdeConsulta = new URLSearchParams(url.search).get('token');
  const t = (desdeFragmento ?? desdeConsulta ?? '').trim();
  return t.length > 0 ? t : null;
}
