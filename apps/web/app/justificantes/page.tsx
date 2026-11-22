import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../components/ui';
import { PantallaJustificantes } from './pantalla';

export const metadata: Metadata = {
  title: 'Justificantes',
};

/**
 * La pantalla lee `?alumno=` para abrir el alta con el alumno ya elegido
 * (desde su expediente o desde la lista de inasistencia), y `useSearchParams()`
 * obliga a un límite de suspense para que `next build` pueda prerenderizar.
 */
export default function JustificantesPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando justificantes…" alto={320} />}>
      <PantallaJustificantes />
    </React.Suspense>
  );
}
