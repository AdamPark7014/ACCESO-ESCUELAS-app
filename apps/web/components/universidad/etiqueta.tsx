import * as React from 'react';
import { Box } from '@mui/material';

export type TonoEtiqueta = 'neutro' | 'primario' | 'exito' | 'aviso' | 'peligro' | 'info';

const TONOS: Record<TonoEtiqueta, { fondo: string; texto: string }> = {
  neutro: { fondo: 'var(--ae-superficie-hundida)', texto: 'var(--ae-texto-suave)' },
  primario: { fondo: 'var(--ae-primario-fondo)', texto: 'var(--ae-primario-texto)' },
  exito: { fondo: 'var(--ae-exito-fondo)', texto: 'var(--ae-exito)' },
  aviso: { fondo: 'var(--ae-aviso-fondo)', texto: 'var(--ae-aviso)' },
  peligro: { fondo: 'var(--ae-peligro-fondo)', texto: 'var(--ae-peligro)' },
  info: { fondo: 'var(--ae-info-fondo)', texto: 'var(--ae-info)' },
};

/**
 * Un estado que se lee y no se pulsa: tono suave, esquinas cortas, sin borde ni sombra. Así no se confunde con un
 * botón (lo que pasaba con los Chip rellenos junto a «Inscribirme»). El color se guarda para lo que se sale de lo normal.
 */
export function Etiqueta({ tono = 'neutro', children }: { tono?: TonoEtiqueta; children: React.ReactNode }) {
  const t = TONOS[tono];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
        px: 1,
        py: 0.25,
        borderRadius: 'var(--ae-radio-sm)',
        bgcolor: t.fondo,
        color: t.texto,
        fontSize: 'var(--ae-texto-sm)',
        fontWeight: 600,
        lineHeight: 1.5,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </Box>
  );
}
