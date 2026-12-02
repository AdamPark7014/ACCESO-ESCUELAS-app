'use client';

import * as React from 'react';
import { Box, Breadcrumbs, Stack, Typography } from '@mui/material';

/**
 * Encabezado de pantalla. Va SIEMPRE como primer hijo de una página.
 *
 * Sustituye al `<Typography variant="h4">Panel</Typography>` suelto que cada
 * pantalla escribía a su manera. La diferencia no es estética: `titulo` sale
 * como el único `<h1>` del documento, que es lo que un lector de pantalla
 * anuncia al cambiar de ruta. Con quince `h4` sueltos y ningún `h1`, quien
 * navega por encabezados no sabe nunca dónde acaba de aterrizar.
 *
 * `descripcion` es para decir qué se hace aquí y de cuándo son los datos, no
 * para repetir el título en pasado. `acciones` es la zona de la derecha: en
 * móvil baja debajo del título en vez de apretujarse.
 *
 * ```tsx
 * <Pagina
 *   titulo="Cobranza"
 *   descripcion="Cargos del ciclo activo. Los pagos entran por el proveedor, no aquí."
 *   acciones={<Button variant="contained">Emitir cargos</Button>}
 * >
 *   …
 * </Pagina>
 * ```
 */
export interface PropsPagina {
  titulo: string;
  descripcion?: React.ReactNode;
  acciones?: React.ReactNode;
  /** Migas para las pantallas de segundo nivel (`Familia › Avisos`). */
  migas?: React.ReactNode;
  children?: React.ReactNode;
}

export function Pagina({ titulo, descripcion, acciones, migas, children }: PropsPagina) {
  return (
    <Stack spacing={3}>
      <Box component="header">
        {migas && (
          <Breadcrumbs sx={{ mb: 1, fontSize: 'var(--ae-texto-xs)' }} aria-label="Ruta">
            {migas}
          </Breadcrumbs>
        )}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ sm: 'flex-start' }}
          justifyContent="space-between"
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h2"
              component="h1"
              // 24 px en el teléfono: 28 se comía la primera pantalla.
              sx={{ wordBreak: 'break-word', fontSize: { xs: 'var(--ae-texto-xl-alto)', sm: undefined } }}
            >
              {titulo}
            </Typography>
            {descripcion && (
              <Typography
                variant="body2"
                sx={{ mt: 0.5, color: 'var(--ae-texto-suave)', maxWidth: '62ch' }}
              >
                {descripcion}
              </Typography>
            )}
          </Box>
          {acciones && (
            <Stack
              direction="row"
              spacing={1}
              sx={{ flexWrap: 'wrap', gap: 1, flexShrink: 0 }}
            >
              {acciones}
            </Stack>
          )}
        </Stack>
      </Box>
      {children}
    </Stack>
  );
}

/**
 * Subtítulo dentro de una pantalla larga. Sale como `<h2>` para que el orden
 * de encabezados no se salte niveles.
 */
export function Seccion({
  titulo,
  descripcion,
  acciones,
  children,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  acciones?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Stack spacing={2} component="section">
      {/**
       * `flexWrap` y `minWidth: 0` no son adorno: sin ellos, una `Seccion` con
       * acciones anchas fuerza el ancho de la página entera. Privacidad
       * desbordaba a 462 px en un teléfono de 375 por un grupo de cuatro
       * botones aquí dentro. Se tapó en esa pantalla; la causa era esta línea,
       * y con ella cualquier pantalla futura repetía el desbordamiento.
       */}
      {/* `gap` y no `spacing`: con `spacing`, MUI pone un margen izquierdo a
          cada hijo menos el primero, y cuando las acciones bajan de renglón
          en el móvil se quedan sangradas 16 px sin motivo. */}
      <Stack
        direction="row"
        alignItems="baseline"
        justifyContent="space-between"
        sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h2">
            {titulo}
          </Typography>
          {descripcion && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {descripcion}
            </Typography>
          )}
        </Box>
        {acciones}
      </Stack>
      {children}
    </Stack>
  );
}
