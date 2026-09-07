'use client';

import * as React from 'react';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import { crearTema } from '../../components/tema';

/**
 * El portal del papá se diseña a 375 px primero (ENDUTIH: celular ≫ PC).
 *
 * No escribe en `localStorage` la densidad global: un tutor que también es
 * director no debe encontrar el panel de dirección en «táctil» al salir.
 * Solo envuelve `/familia/*` con el tema táctil (misma idea que la caseta).
 */
export default function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const heredado = useTheme();
  const tema = React.useMemo(
    () => crearTema('tactil', { color: heredado.palette.primary.main }),
    [heredado.palette.primary.main],
  );
  return <ThemeProvider theme={tema}>{children}</ThemeProvider>;
}
