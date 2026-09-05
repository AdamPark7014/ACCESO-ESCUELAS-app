import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaFamilias } from './pantalla';

export const metadata: Metadata = {
  title: 'Familias',
};

/**
 * El buscador, el filtro y la ficha abierta viven en la dirección
 * (`_piezas/filtros.ts`), y `useSearchParams()` obliga a un límite de
 * suspense: sin él, `next build` falla al prerenderizar esta ruta. El
 * envoltorio es todo lo que hay aquí; la pantalla entera está en
 * `pantalla.tsx`.
 */
export default function FamiliasPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando el censo de familias…" alto={320} />}>
      <PantallaFamilias />
    </React.Suspense>
  );
}
