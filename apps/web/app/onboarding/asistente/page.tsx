import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../../components/ui';
import { PantallaAsistente } from './pantalla';

export const metadata: Metadata = {
  title: 'Asistente de estructura',
};

/**
 * El paso abierto vive en la dirección (`?paso=carga`) y `useSearchParams()` obliga a un límite de suspense: sin él,
 * `next build` falla al prerenderizar esta ruta. La pantalla está en `pantalla.tsx`.
 */
export default function AsistentePage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Abriendo el asistente…" alto={320} />}>
      <PantallaAsistente />
    </React.Suspense>
  );
}
