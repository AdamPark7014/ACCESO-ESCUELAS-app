import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaAcceso } from './pantalla';

export const metadata: Metadata = {
  title: 'Acceso y enrolamiento',
};

/**
 * Los filtros de la pantalla viven en la dirección (ver `_piezas/filtros.ts`),
 * y `useSearchParams()` obliga a un límite de suspense: sin él, `next build`
 * falla al prerenderizar esta ruta. El envoltorio es todo lo que hay aquí; la
 * pantalla entera está en `pantalla.tsx`.
 */
export default function AccesoPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando el padrón de acceso…" alto={320} />}>
      <PantallaAcceso />
    </React.Suspense>
  );
}
