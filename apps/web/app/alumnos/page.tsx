import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaAlumnos } from './pantalla';

export const metadata: Metadata = {
  title: 'Alumnos',
};

/**
 * El buscador y los filtros del padrón viven en la dirección
 * (`_piezas/filtros.ts`), y `useSearchParams()` obliga a un límite de
 * suspense: sin él, `next build` falla al prerenderizar esta ruta. El
 * envoltorio es todo lo que hay aquí; la pantalla entera está en
 * `pantalla.tsx`.
 */
export default function AlumnosPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando el padrón…" alto={320} />}>
      <PantallaAlumnos />
    </React.Suspense>
  );
}
