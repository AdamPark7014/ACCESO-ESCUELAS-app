'use client';

import * as React from 'react';
import { Box, Stack, Typography } from '@mui/material';

/**
 * El monograma del producto. Dos barras y un dintel: un torniquete visto de
 * frente, que es literalmente lo que hay en la puerta del colegio.
 *
 * Se dibuja en SVG y hereda `currentColor`, así que sigue al color de marca
 * del tema sin tener que exportar un logo por colegio. Cuando el colegio suba
 * el suyo, `MarcaColegio.logo` lo sustituye y esto queda de respaldo.
 */
export function Marca({
  tamano = 32,
  conNombre = false,
  nombre = 'Acceso Escuelas',
}: {
  tamano?: number;
  conNombre?: boolean;
  nombre?: string;
}) {
  const icono = (
    <Box
      component="svg"
      viewBox="0 0 48 48"
      role="img"
      aria-label={nombre}
      sx={{ width: tamano, height: tamano, color: 'var(--ae-primario)', flexShrink: 0 }}
    >
      <rect width="48" height="48" rx="12" fill="currentColor" />
      {/* Dintel y postes en blanco: el contraste contra el relleno de marca
          lo garantiza `paletaDeMarca`, no el ojo. */}
      <rect x="11" y="12" width="26" height="5" rx="2.5" fill="#ffffff" />
      <rect x="11" y="20" width="5.5" height="16" rx="2.75" fill="#ffffff" />
      <rect x="31.5" y="20" width="5.5" height="16" rx="2.75" fill="#ffffff" />
      {/* La persona que pasa. */}
      <circle cx="24" cy="24.5" r="3.4" fill="#ffffff" />
      <path d="M18.6 36c0-3 2.4-5.4 5.4-5.4s5.4 2.4 5.4 5.4z" fill="#ffffff" />
    </Box>
  );

  if (!conNombre) return icono;

  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
      {icono}
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          sx={{
            display: 'block',
            fontWeight: 700,
            lineHeight: 1.1,
            fontSize: Math.max(14, tamano * 0.38),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {nombre}
        </Typography>
      </Box>
    </Stack>
  );
}
