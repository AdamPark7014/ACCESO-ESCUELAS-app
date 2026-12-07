/**
 * Oferta, Planes de estudio y Citas son de un plantel con un nivel de oferta libre (universidad: periodos,
 * secciones, citas de inscripción). En un colegio solo K-12 la sesión llega con `ofertaLibre: false` y esas
 * pantallas no se ofrecen: ningún menú lleva a algo que no aplica. Sin dato (sesión de antes del cambio) tampoco.
 */
export interface BanderasDeUniversidad {
  puedeGestionarOferta: boolean;
  puedeAprobarOferta: boolean;
  puedePublicarOferta: boolean;
  puedeGestionarCitas: boolean;
  puedeGestionarBloqueos: boolean;
  ofertaLibre?: boolean;
}

export function segunOfertaLibre<P extends BanderasDeUniversidad>(p: P, ofertaLibre: boolean | null | undefined): P {
  if (ofertaLibre === true) return { ...p, ofertaLibre: true };
  return {
    ...p,
    ofertaLibre: false,
    puedeGestionarOferta: false,
    puedeAprobarOferta: false,
    puedePublicarOferta: false,
    puedeGestionarCitas: false,
    puedeGestionarBloqueos: false,
  };
}
