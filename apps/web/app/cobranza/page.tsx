import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaCobranza } from './pantalla';

export const metadata: Metadata = {
  title: 'Cobranza',
};

/**
 * Los filtros y la vuelta de la pasarela viven en la dirección
 * (`_piezas/filtros.ts` y `_piezas/retorno-pago.ts`), y `useSearchParams()`
 * obliga a un límite de suspense: sin él, `next build` falla al prerenderizar
 * esta ruta. El envoltorio es todo lo que hay aquí; la pantalla entera está en
 * `pantalla.tsx`.
 */
export default function CobranzaPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando la cobranza…" alto={320} />}>
      <PantallaCobranza />
    </React.Suspense>
  );
}
