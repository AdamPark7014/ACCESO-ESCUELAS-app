import * as React from 'react';
import type { Metadata } from 'next';
import { Cargando } from '../../../../components/ui';
import { PantallaDeAcuses } from '../../_piezas/pantalla-acuses';

export const metadata: Metadata = {
  title: 'Comunicado enviado',
};

/** Quién leyó y quién confirmó «Enterado» en un comunicado que mandé. */
export default function AcusesDeComunicadoPage({ params }: { params: { id: string } }) {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando el comunicado…" alto={320} />}>
      <PantallaDeAcuses comunicadoId={params.id} />
    </React.Suspense>
  );
}
