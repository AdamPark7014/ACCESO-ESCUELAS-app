'use client';

import * as React from 'react';
import { Box, type SxProps, type Theme } from '@mui/material';

/**
 * Texto que solo existe para el lector de pantalla.
 *
 * ── Por qué hace falta un primitivo para esto ──
 *
 * Media docena de sitios del panel necesitan decir algo que en pantalla ya se
 * ve de otra forma: el esqueleto de carga («Cargando…» donde el ojo ve barras
 * grises), la caseta (el nombre de quien acaba de pasar, que visualmente es una
 * tarjeta enorme), o el estado del sondeo. Sin esto, cada uno se inventa su
 * bloque de ocultación, y ya pasó una vez: `cargando.tsx` documenta que un
 * `width: 1` en `sx` **no es un píxel sino el 100 %** —MUI trata 0..1 como
 * fracción— y ese descuido dejó un bloque de 1265 px empujando el documento
 * 300 px a la derecha en toda la aplicación.
 *
 * ── Por qué no `display: none` ni `visibility: hidden` ──
 *
 * Las dos lo esconden también del lector de pantalla, que es justo lo
 * contrario de lo que se quiere. La receta de abajo es la única que lo saca del
 * flujo visual dejándolo en el árbol de accesibilidad.
 *
 * `clip` está obsoleto en favor de `clip-path`, y aun así se declara: Safari y
 * los lectores más viejos siguen dependiendo de él, y las dos reglas juntas no
 * se estorban.
 */
export const ESTILO_SOLO_LECTOR: SxProps<Theme> = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  border: 0,
};

export function SoloLector({
  children,
  /** `output`, `p`, `span`… Por omisión un `span`, que no rompe ningún flujo. */
  como = 'span',
  ...resto
}: {
  children: React.ReactNode;
  como?: React.ElementType;
} & React.ComponentPropsWithoutRef<'span'>) {
  return (
    <Box component={como} sx={ESTILO_SOLO_LECTOR} {...resto}>
      {children}
    </Box>
  );
}
