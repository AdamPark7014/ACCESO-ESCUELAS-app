/**
 * Las pantallas que se abren SIN sesión: elegir contraseña con una invitación,
 * pedir un enlace de recuperación, restablecer con él y escribir el código de
 * la verificación en dos pasos (`/verificar`: el correo y la contraseña ya
 * estaban bien, pero todavía no hay sesión). También `/pago-listo`: a donde
 * regresa la pasarela a quien pagó desde la app, que en el navegador no entró.
 *
 * `SesionGuard` no les pide entrar y `Chasis` no les pinta el menú: quien llega
 * aquí todavía no es nadie para el panel. Se decide por la ruta, no por un
 * parámetro, para que un enlace pegado a medias nunca muestre el menú de otro.
 */
export const RUTAS_PUBLICAS = ['/bienvenida', '/olvide', '/restablecer', '/verificar', '/pago-listo'] as const;

/**
 * Pantallas que SÍ piden sesión pero se hacen sin el menú del panel: el alta de la verificación en dos pasos es un
 * camino de pasos, uno a la vez, y cuando el colegio la exige es lo único que la API deja abierto (todo lo demás
 * contesta 403 hasta terminarla). Un menú con catorce destinos que no abren no ayuda a nadie.
 */
export const RUTAS_SIN_MENU = ['/cuenta/dos-pasos'] as const;

function sinBarraFinal(ruta: string): string {
  return ruta.length > 1 ? ruta.replace(/\/+$/, '') : ruta;
}

export function esRutaPublica(ruta: string | null | undefined): boolean {
  if (!ruta) return false;
  return (RUTAS_PUBLICAS as readonly string[]).includes(sinBarraFinal(ruta));
}

/** Sin el menú ni la barra del panel: las públicas y las de `RUTAS_SIN_MENU`. */
export function esRutaSinMenu(ruta: string | null | undefined): boolean {
  if (!ruta) return false;
  return esRutaPublica(ruta) || (RUTAS_SIN_MENU as readonly string[]).includes(sinBarraFinal(ruta));
}

/** El alta guiada de la verificación en dos pasos: a donde `SesionGuard` manda a quien la debe activar. */
export const RUTA_ALTA_DOS_PASOS = '/cuenta/dos-pasos';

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
