'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { colorDeModulo, TINTE_MODULO, type FondoDeModulo, type Modulo } from '@escuela/diseno';

/**
 * El icono de un módulo dentro de su cuadro tintado (boceto aprobado, 04-12-2026).
 *
 * El trazo va en el color del módulo y detrás lleva un cuadrito redondeado de ese
 * mismo color al 16 %: con eso el menú se recorre por color antes que por lectura
 * (asistencia verde azulado, alumnos azul, familias rosa…). El gris solo es de lo
 * administrativo.
 *
 * `sobre` dice en qué fondo se pinta, porque un mismo tono no se lee igual en la
 * pizarra del menú que en el blanco de la barra del teléfono: `colorDeModulo` lo
 * aclara u oscurece lo justo para llegar a 3:1 (WCAG 1.4.11) sin cambiarle el tono.
 *
 * Es decoración: la etiqueta del destino ya dice qué es, por eso va `aria-hidden`.
 */
export function IconoModulo({
  modulo,
  sobre = 'claro',
  tamano = 28,
  children,
}: {
  modulo: Modulo;
  sobre?: FondoDeModulo;
  /** Lado del cuadro en px. El icono interior mide el 64 %. */
  tamano?: number;
  /** El icono de MUI (`<PeopleIcon />`). Hereda el color del módulo. */
  children: React.ReactNode;
}) {
  const color = colorDeModulo(modulo, sobre);
  return (
    <Box
      component="span"
      aria-hidden
      data-modulo={modulo}
      sx={{
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        width: tamano,
        height: tamano,
        borderRadius: tamano >= 32 ? '8px' : '7px',
        color,
        bgcolor: `color-mix(in srgb, ${color} ${TINTE_MODULO}%, transparent)`,
        '& svg': { fontSize: Math.round(tamano * 0.64) },
      }}
    >
      {children}
    </Box>
  );
}
