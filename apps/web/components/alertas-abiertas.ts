'use client';

/**
 * Cuántas alertas de puerta siguen abiertas (ADR-0011), para el contador del
 * destino «Reglas de acceso» en el menú. Sondea cada minuto con la pestaña a
 * la vista; sin permiso o sin red, cero — un contador que falla no estorba.
 */
import * as React from 'react';
import { alertasDePuerta } from '../lib/api';

export function useAlertasAbiertas(activo: boolean, tenantId: string | null | undefined): number {
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (!activo || !tenantId) return;
    let vivo = true;
    const leer = () => {
      if (document.visibilityState !== 'visible') return;
      alertasDePuerta
        .resumen(tenantId)
        .then((r) => vivo && setN(r.totalAbiertas))
        .catch(() => vivo && setN(0));
    };
    leer();
    const id = window.setInterval(leer, 60_000);
    return () => {
      vivo = false;
      window.clearInterval(id);
    };
  }, [activo, tenantId]);
  return n;
}
