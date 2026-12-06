import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../../components/ui';
import { PantallaNuevoComunicado } from '../_piezas/pantalla-nuevo-comunicado';

export const metadata: Metadata = {
  title: 'Nuevo comunicado',
};

export default function NuevoComunicadoPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando el formulario…" alto={320} />}>
      <PantallaNuevoComunicado />
    </React.Suspense>
  );
}
