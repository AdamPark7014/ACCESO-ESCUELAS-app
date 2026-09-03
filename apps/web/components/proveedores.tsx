'use client';

import * as React from 'react';
import { createTheme, ThemeProvider, CssBaseline } from '@mui/material';

const tema = createTheme({
  palette: { mode: 'light', primary: { main: '#0f5c9c' } },
  shape: { borderRadius: 10 },
});

export function Proveedores({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider theme={tema}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
