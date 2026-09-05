'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/* ══════════════════════════════════════════════════════════════════════════
   LA VUELTA DE LA PASARELA

   Stripe y Mercado Pago no devuelven al usuario a la pantalla: lo devuelven a
   una dirección que el servidor les dio al crear la sesión. Son estas, y
   están escritas en `apps/api/src/escuela/pagos.service.ts`:

     Stripe        success_url  →  /cobranza?pago=ok&cargo=<id>
                   cancel_url   →  /cobranza?pago=cancel&cargo=<id>
     Mercado Pago  success      →  /cobranza?pago=ok&cargo=<id>
                   failure      →  /cobranza?pago=fail&cargo=<id>
                   pending      →  /cobranza?pago=pending&cargo=<id>

   Hasta hoy la pantalla no leía nada de eso: el papá pagaba, volvía, y veía
   la misma lista de siempre sin una sola palabra sobre lo que acababa de
   hacer. Peor con `pago=cancel`, que es indistinguible de no haber ido nunca.

   ── El matiz que hay que decir en voz alta ──

   `pago=ok` significa que la PASARELA terminó bien, no que el colegio ya lo
   sepa. Quien marca el cargo como pagado es el webhook
   (`pagos-webhook.controller.ts`), que llega por su cuenta y puede tardar. Así
   que un `ok` con el cargo todavía en PENDIENTE no es un error: es el hueco
   normal entre el banco y nosotros, y la pantalla lo explica en vez de dejar
   al papá pensando que pagó dos veces.
   ══════════════════════════════════════════════════════════════════════════ */

export type ResultadoPago = 'ok' | 'cancel' | 'fail' | 'pending';

const VALIDOS: ResultadoPago[] = ['ok', 'cancel', 'fail', 'pending'];

function esResultado(v: string | null): v is ResultadoPago {
  return v !== null && (VALIDOS as string[]).includes(v);
}

export function useRetornoDePago() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const bruto = parametros.get('pago');
  const resultado: ResultadoPago | null = esResultado(bruto) ? bruto : null;
  const cargoId = parametros.get('cargo');
  const cadena = parametros.toString();

  /** Quita `pago` y `cargo` de la dirección conservando los filtros. */
  const descartar = React.useCallback(() => {
    const p = new URLSearchParams(cadena);
    p.delete('pago');
    p.delete('cargo');
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  return { resultado, cargoId, descartar };
}

export interface TextoRetorno {
  tono: 'success' | 'info' | 'warning' | 'error';
  titulo: string;
  cuerpo: string;
}

/**
 * Qué decirle a quien vuelve. `yaFiguraPagado` es lo que sabemos NOSOTROS del
 * cargo tras recargar la lista, y cambia el mensaje del caso `ok`: si el
 * webhook ya llegó se confirma sin matices; si no, se dice que falta el aviso
 * de la pasarela y que no hay que volver a pagar.
 */
export function textoDeRetorno(
  resultado: ResultadoPago,
  yaFiguraPagado: boolean,
): TextoRetorno {
  switch (resultado) {
    case 'ok':
      return yaFiguraPagado
        ? {
            tono: 'success',
            titulo: 'Pago registrado',
            cuerpo: 'El colegio ya tiene constancia. El cargo aparece como pagado.',
          }
        : {
            tono: 'info',
            titulo: 'La pasarela aceptó el pago',
            cuerpo:
              'Falta que nos llegue su aviso para marcar el cargo como pagado; suele tardar unos segundos. No lo pagues otra vez: si en unos minutos sigue igual, avisa a la administración con la fecha y la hora.',
          };
    case 'pending':
      return {
        tono: 'warning',
        titulo: 'El pago quedó en revisión',
        cuerpo:
          'Mercado Pago todavía no lo aprueba —pasa con transferencias y pagos en efectivo—. El cargo sigue pendiente hasta que se confirme, y no hay que hacer nada más por ahora.',
      };
    case 'cancel':
      return {
        tono: 'info',
        titulo: 'No se completó el pago',
        cuerpo: 'Saliste del cobro antes de terminar. No se cobró nada y el cargo sigue igual.',
      };
    case 'fail':
      return {
        tono: 'error',
        titulo: 'La pasarela rechazó el pago',
        cuerpo:
          'No se cobró nada. Suele ser la tarjeta —fondos, límite o datos—; puedes intentarlo otra vez o con otro medio.',
      };
  }
}
