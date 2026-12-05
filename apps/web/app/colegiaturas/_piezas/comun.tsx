'use client';

import * as React from 'react';
import { Box, Typography } from '@mui/material';

import { pesos } from '../../../lib/formato';

// Las etiquetas y las fechas viven en `etiquetas.ts`; se reexportan para no mover los imports de nadie.
export * from './etiquetas';

/** Lo que pesa en un cargo: vencido, recargo, beca. Palabra + punto, nunca solo color. */
export function MarcasCargo({
  vencido,
  recargoCentavos,
  descuentoCentavos,
}: {
  vencido: boolean;
  recargoCentavos: number;
  descuentoCentavos: number;
}) {
  // Una línea de texto y no tres píldoras: en el teléfono las píldoras se
  // apilaban y cada cargo ocupaba media pantalla (revisión a ojo, 02-12-2026).
  const partes: React.ReactNode[] = [];
  if (vencido) {
    partes.push(
      <Box
        key="v"
        component="span"
        sx={{ color: 'var(--ae-aviso)', fontWeight: 600, whiteSpace: 'nowrap' }}
      >
        Vencido
      </Box>,
    );
  }
  if (recargoCentavos > 0) {
    partes.push(
      <Box key="r" component="span" sx={{ whiteSpace: 'nowrap' }}>
        recargo {pesos(recargoCentavos)}
      </Box>,
    );
  }
  if (descuentoCentavos > 0) {
    partes.push(
      <Box key="b" component="span" sx={{ color: 'var(--ae-exito)', whiteSpace: 'nowrap' }}>
        beca −{pesos(descuentoCentavos)}
      </Box>,
    );
  }
  if (!partes.length) return null;
  return (
    <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
      {partes.flatMap((p, i) => (i ? [' · ', p] : [p]))}
    </Typography>
  );
}

// El recibo (y su impresión) vive en `recibo.tsx`.
export { DialogoRecibo } from './recibo';
