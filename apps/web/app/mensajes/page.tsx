import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaMensajes } from './_piezas/pantalla-mensajes';

export const metadata: Metadata = {
  title: 'Mensajes',
};

/**
 * Mensajes directos maestro-familia y comunicados. La conversación o el comunicado abierto viven en la dirección
 * (`?c=`, `?comunicado=`), y `useSearchParams()` obliga a un límite de suspense: el envoltorio es todo lo que hay
 * aquí; la pantalla está en `_piezas/pantalla-mensajes.tsx`.
 */
export default function MensajesPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando los mensajes…" alto={320} />}>
      <PantallaMensajes />
    </React.Suspense>
  );
}
