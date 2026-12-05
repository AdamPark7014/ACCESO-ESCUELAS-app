/**
 * Qué entrada del menú se enciende en la ruta actual: la más específica que casa.
 *
 * Con `estaActivo` a secas, `/mi-aula` y `/mi-aula/calificaciones` quedan encendidas a la vez (la primera es prefijo
 * de la segunda) y el menú dice dos lugares donde el alumno está en uno. Aquí gana la ruta más larga que casa.
 * `/` solo con `/` exacto, o marcaría siempre.
 */
const casa = (href: string, ruta: string): boolean => {
  if (href === '/') return ruta === '/';
  return ruta === href || ruta.startsWith(`${href}/`);
};

export function hrefActivo(hrefs: readonly string[], ruta: string): string | null {
  let mejor: string | null = null;
  for (const h of hrefs) {
    if (!casa(h, ruta)) continue;
    if (mejor === null || h.length > mejor.length) mejor = h;
  }
  return mejor;
}
