'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { comunicadosApi, conversacionesApi } from '../../../lib/api-mensajes';
import type { CapacidadesDeMensajes } from './vistas';

/**
 * El número de la insignia de «Mensajes» en el menú: los mensajes sin leer de la familia o del maestro, más los
 * comunicados sin leer de la familia o del alumno. Lo calcula el servidor (`conversaciones/resumen` y el
 * `sinLeer` de la bandeja de comunicados); aquí solo se suma.
 *
 * Se recuenta al navegar, cada minuto con la pestaña a la vista, y cuando una pantalla de mensajes avisa que leyó
 * algo (`avisarCambioDeMensajes`), para que el número del menú no tarde en bajar. Sin permiso o sin red, cero: un
 * contador que falla no estorba (mismo criterio que `useAlertasAbiertas`).
 */

export const EVENTO_MENSAJES_AL_DIA = 'ae:mensajes-al-dia';

/** Lo llaman las pantallas de mensajes al leer un mensaje o un comunicado. */
export function avisarCambioDeMensajes(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_MENSAJES_AL_DIA));
}

export interface ConteoSinLeer {
  /** Mensajes directos sin leer (lado maestro o lado familia). */
  mensajes: number;
  /** Comunicados sin leer (familia y alumno). */
  comunicados: number;
}

const SIN_NADA: ConteoSinLeer = { mensajes: 0, comunicados: 0 };

/** Los dos números por separado: la pantalla los pone en cada pestaña y el menú los suma. */
export function useConteoSinLeer(caps: CapacidadesDeMensajes, tenantId: string | null | undefined): ConteoSinLeer {
  const [n, setN] = React.useState<ConteoSinLeer>(SIN_NADA);
  const ruta = usePathname();
  const conMensajes = caps.puedeMensajearFamilias || caps.puedeMensajearDocentes;
  const conComunicados = caps.puedeVerComunicados;
  const activo = Boolean(tenantId) && (conMensajes || conComunicados);

  React.useEffect(() => {
    if (!activo || !tenantId) return;
    let vivo = true;
    const leer = () => {
      if (document.visibilityState !== 'visible') return;
      // Cada número falla por su cuenta: un contador que no responde vale cero y no estorba al otro.
      Promise.all([
        conMensajes
          ? conversacionesApi.resumen(tenantId).then((r) => r.noLeidos, () => 0)
          : Promise.resolve(0),
        conComunicados
          ? comunicadosApi.bandeja(tenantId).then((r) => r.sinLeer, () => 0)
          : Promise.resolve(0),
      ]).then(([mensajes, comunicados]) => {
        if (vivo) setN((previo) => (previo.mensajes === mensajes && previo.comunicados === comunicados ? previo : { mensajes, comunicados }));
      });
    };
    leer();
    const id = window.setInterval(leer, 60_000);
    window.addEventListener(EVENTO_MENSAJES_AL_DIA, leer);
    return () => {
      vivo = false;
      window.clearInterval(id);
      window.removeEventListener(EVENTO_MENSAJES_AL_DIA, leer);
    };
    // `ruta` está para recontar al navegar.
  }, [activo, tenantId, conMensajes, conComunicados, ruta]);

  return activo ? n : SIN_NADA;
}

/** El número de la insignia del menú: todo lo que está sin leer en Mensajes. */
export function useMensajesSinLeer(caps: CapacidadesDeMensajes, tenantId: string | null | undefined): number {
  const n = useConteoSinLeer(caps, tenantId);
  return n.mensajes + n.comunicados;
}
