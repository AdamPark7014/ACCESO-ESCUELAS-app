'use client';

import * as React from 'react';

/**
 * Repite `accion` cada `cadaMs` mientras la pestaña se ve, y una vez más al volver a ella. Con la pestaña oculta
 * no pide nada: un chat abierto en segundo plano no debe gastar datos ni batería de un teléfono.
 *
 * `accion` puede cambiar en cada render (se lee por referencia): el intervalo no se reinicia por eso.
 */
export function useSondeo(accion: () => void, cadaMs: number, activo = true): void {
  const ultima = React.useRef(accion);
  ultima.current = accion;

  React.useEffect(() => {
    if (!activo) return;
    const tic = () => {
      if (document.visibilityState === 'visible') ultima.current();
    };
    const id = window.setInterval(tic, cadaMs);
    document.addEventListener('visibilitychange', tic);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tic);
    };
  }, [activo, cadaMs]);
}
