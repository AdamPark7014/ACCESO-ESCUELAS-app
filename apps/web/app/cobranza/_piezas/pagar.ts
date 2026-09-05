'use client';

import * as React from 'react';
import { cobranzaAuditada, cobranzaEscolar, type ProveedorDePago } from '../../../lib/api';
import { useAviso } from '../../../components/ui';
import type { CargoAPagar } from './dialogo-pago';

/* ══════════════════════════════════════════════════════════════════════════
   COBRAR UN CARGO — la misma lógica para el colegio y para el papá

   Las dos vistas de esta pantalla pagan igual, y lo delicado no es la
   petición: es leer bien la respuesta. `RespuestaCheckout` puede volver de
   tres formas y cada una obliga a algo distinto:

     modo: 'DEMO'                → el cargo YA está pagado en la base y no se
                                   cobró nada. Hay que recargar y, si no era
                                   lo que se pidió, gritarlo.
     checkoutUrl presente        → hay que salir del panel al sitio de la
                                   pasarela. El cargo sigue PENDIENTE hasta
                                   que llegue el webhook.
     ni una cosa ni la otra      → la pasarela aceptó y no dijo a dónde ir.
                                   Raro, pero posible en Mercado Pago cuando
                                   no manda `init_point`; hay que decir que no
                                   se cobró nada en vez de dejar la pantalla
                                   como si algo hubiera pasado.

   Está en un hook y no copiado en las dos vistas justamente por el segundo
   punto: la comparación entre lo que se pidió y lo que contestó el servidor
   es el corazón de la honestidad de esta pantalla, y no puede diverger.
   ══════════════════════════════════════════════════════════════════════════ */

export interface Simulacion {
  alumno: string;
  /** Lo que el usuario pidió, no lo que pasó. Es la mitad interesante. */
  proveedorPedido: ProveedorDePago;
}

export function usePagar(tenantId: string | null, recargar: () => Promise<void>) {
  const aviso = useAviso();
  const [cargo, setCargo] = React.useState<CargoAPagar | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [simulacion, setSimulacion] = React.useState<Simulacion | null>(null);

  const cerrar = React.useCallback(() => setCargo(null), []);

  /**
   * `motivo` llega solo cuando se pidió la simulación a sabiendas: el diálogo
   * lo exige ahí y en ningún otro caso. Cuando viene, la petición va por
   * `checkoutConMotivo`, que manda lo mismo más el motivo para que quede en la
   * bitácora; el porqué de que sea otra función y no un parámetro más de
   * `checkout` está en el bloque `B3-RELOJ` de `lib/api.ts`.
   */
  const pagar = React.useCallback(
    async (proveedor: ProveedorDePago, motivo?: string) => {
      if (!tenantId || !cargo) return;
      setOcupado(true);
      try {
        const r = motivo
          ? await cobranzaAuditada.checkoutConMotivo(tenantId, cargo.id, proveedor, motivo)
          : await cobranzaEscolar.checkout(tenantId, cargo.id, proveedor);

        if (r.modo === 'DEMO') {
          setCargo(null);
          if (proveedor === 'DEMO') {
            aviso.aviso(
              `Simulación hecha: el cargo de ${cargo.alumno} figura pagado y no se cobró nada. El motivo quedó en la bitácora.`,
            );
          } else {
            // El aviso efímero no basta para esto: se queda fijo en la
            // pantalla hasta que alguien lo cierre.
            setSimulacion({ alumno: cargo.alumno, proveedorPedido: proveedor });
          }
          await recargar();
          return;
        }

        if (r.checkoutUrl) {
          // Se abandona la aplicación. No se recarga nada ni se cierra el
          // diálogo: el navegador se va y volverá por `?pago=…`.
          window.location.href = r.checkoutUrl;
          return;
        }

        setCargo(null);
        aviso.error(
          'La pasarela aceptó la solicitud pero no dijo a dónde ir a pagar. No se cobró nada; vuelve a intentarlo o avisa a la administración del colegio.',
        );
      } catch (e) {
        // `desdeError` distingue el 400 de «el cargo no está pendiente» de una
        // caída, y el 403 de «no puedes pagar esto» se pinta como aviso, no
        // como error rojo.
        aviso.desdeError(e);
      } finally {
        setOcupado(false);
      }
    },
    [tenantId, cargo, aviso, recargar],
  );

  return {
    /** El cargo que está en el diálogo, o `null` si está cerrado. */
    cargo,
    abrir: setCargo,
    cerrar,
    ocupado,
    pagar,
    simulacion,
    olvidarSimulacion: React.useCallback(() => setSimulacion(null), []),
  };
}
