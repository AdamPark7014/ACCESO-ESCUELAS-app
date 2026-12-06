import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../../components/ui';
import { PantallaReportadas } from '../_piezas/pantalla-reportadas';

export const metadata: Metadata = {
  title: 'Conversaciones reportadas',
};

export default function ConversacionesReportadasPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando los reportes…" alto={320} />}>
      <PantallaReportadas />
    </React.Suspense>
  );
}
