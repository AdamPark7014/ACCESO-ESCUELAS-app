import { destacadosDe, type Capacidad, type Navegacion } from './acceso';

/**
 * Lo de universidad (bloque 5) solo existe donde el colegio tiene un nivel con oferta libre. El rol dice quién
 * puede gestionar la oferta; el colegio dice si hay oferta que gestionar. La web aplica lo mismo con `ofertaLibre`
 * de `/auth/yo` (`apps/web/lib/oferta-libre.ts`), y `GET /me/navegacion` con esta función: un director de un
 * colegio solo K-12 no ve Oferta, Planes de estudio ni Citas en ningún cliente.
 */
export const DESTINOS_DE_UNIVERSIDAD = ['oferta', 'planes-estudio', 'citas-inscripcion'] as const;

/** Las capacidades que se apagan en un colegio sin universidad (las mismas que apaga la web). */
export const CAPACIDADES_DE_UNIVERSIDAD: readonly Capacidad[] = [
  'puedeGestionarOferta',
  'puedeAprobarOferta',
  'puedePublicarOferta',
  'puedeGestionarCitas',
  'puedeGestionarBloqueos',
];

/** ¿El menú trae algo de universidad? Si no, no hace falta preguntar a la base. */
export function traeDestinosDeUniversidad(nav: Navegacion): boolean {
  return nav.destinos.some((d) => (DESTINOS_DE_UNIVERSIDAD as readonly string[]).includes(d.clave));
}

/**
 * Quita del menú lo de universidad cuando el colegio no tiene oferta libre. Con `true`, o sin saberlo (`null`),
 * el menú queda igual. Misma forma de respuesta; nunca deja cero destinos.
 */
export function navegacionSegunOfertaLibre(nav: Navegacion, ofertaLibre: boolean | null | undefined): Navegacion {
  if (ofertaLibre !== false || !traeDestinosDeUniversidad(nav)) return nav;
  const fuera = new Set<string>(DESTINOS_DE_UNIVERSIDAD);
  const destinos = nav.destinos.filter((d) => !fuera.has(d.clave));
  if (destinos.length === 0) return nav;
  const capacidades = { ...nav.capacidades };
  for (const c of CAPACIDADES_DE_UNIVERSIDAD) capacidades[c] = false;
  const claves = destinos.map((d) => d.clave);
  return {
    ...nav,
    capacidades,
    destinos,
    grupos: nav.grupos.filter((g) => destinos.some((d) => d.grupo === g.clave)),
    inicio: claves.includes(nav.inicio) ? nav.inicio : claves[0],
    destacados: destacadosDe(nav.usuario.rol, claves),
  };
}
