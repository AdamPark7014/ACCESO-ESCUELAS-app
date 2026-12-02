'use client';

import * as React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useMarcaColegio } from './contexto-marca';

/**
 * La marca que se ve arriba a la izquierda: el escudo del colegio si lo subió,
 * y si no el monograma del producto.
 *
 * El monograma son dos barras y un dintel: un torniquete visto de frente, que
 * es literalmente lo que hay en la puerta del colegio. Se dibuja en SVG y
 * hereda `currentColor`, así que sigue al color de marca del tema.
 *
 * El escudo del colegio se pinta **siempre con `<img>`**, nunca inyectando el
 * SVG en el documento. Es una imagen que sube un cliente: un SVG en línea
 * puede traer `<script>`, y estaría corriendo dentro de la sesión del director.
 *
 * Antes de que haya sesión —la pantalla de entrada— no se sabe de qué colegio
 * se trata, así que ahí sale el monograma. Es lo correcto: el login es del
 * producto todavía, no del plantel.
 */
export function Marca({
  tamano = 32,
  conNombre = false,
  nombre,
}: {
  tamano?: number;
  conNombre?: boolean;
  /** Se pasa solo para forzar un rótulo; por omisión manda el del colegio. */
  nombre?: string;
}) {
  const { marca } = useMarcaColegio();
  const rotulo = nombre ?? marca?.nombre ?? 'Acceso Escuelas';

  const icono = marca?.logo ? (
    <Box
      component="img"
      src={marca.logo}
      // Con el nombre al lado el escudo es decoración y un `alt` vacío evita
      // que el lector lo diga dos veces. Suelto, el escudo ES la marca.
      alt={conNombre ? '' : rotulo}
      sx={{
        width: tamano,
        height: tamano,
        flexShrink: 0,
        // Escudos que llegan cuadrados, apaisados o con margen propio: se
        // encajan sin recortar. Un escudo deformado se ve peor que uno chico.
        objectFit: 'contain',
      }}
    />
  ) : (
    <Box
      component="svg"
      viewBox="0 0 48 48"
      // Con el nombre al lado, el icono es decoración: si conservara su
      // `role="img" aria-label`, el chasis anunciaría «Acceso Escuelas Acceso
      // Escuelas» en cada página. Suelto sí es la única marca que hay, y
      // entonces tiene que nombrarse.
      {...(conNombre ? { 'aria-hidden': true } : { role: 'img', 'aria-label': rotulo })}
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
          title={typeof rotulo === 'string' ? rotulo : undefined}
        >
          {rotulo}
        </Typography>
      </Box>
    </Stack>
  );
}
