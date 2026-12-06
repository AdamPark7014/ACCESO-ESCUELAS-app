'use client';

import * as React from 'react';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';
import { Marca } from './marca';

/**
 * El marco de lo que se ve SIN sesión: entrar, pedir un enlace, elegir contraseña.
 *
 * Es una sola tarjeta centrada sobre el degradado leve de la marca, sin menú
 * lateral ni barra: todavía no es el panel de nadie. Entrar al panel
 * (`SesionGuard`) y las tres pantallas de contraseña (`/olvide`, `/bienvenida`,
 * `/restablecer`) lo comparten para que se vean como lo que son: la misma puerta.
 */
export function EntradaPublica({
  titulo,
  descripcion,
  pie,
  ancho = 420,
  children,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  pie?: React.ReactNode;
  /** Ancho máximo de la tarjeta en px. Los pasos guiados de la verificación en dos pasos piden más aire (letra grande). */
  ancho?: number;
  children: React.ReactNode;
}) {
  return (
    <Box
      component="main"
      id="contenido"
      sx={{
        display: 'grid',
        justifyItems: 'center',
        // En el teléfono la tarjeta se ancla arriba: pasa de «comprobando el enlace» a la
        // contraseña o al «ya no sirve» y, centrada, crece o se encoge hacia los dos lados y el
        // logo y el título brincan. Anclada, solo se mueve lo que está debajo (salto de diseño).
        alignItems: { xs: 'start', sm: 'center' },
        minHeight: '100dvh',
        p: { xs: 2, sm: 4 },
        pt: { xs: 6, sm: 4 },
        // Un degradado muy leve de la marca: la pantalla de entrada es lo
        // primero que ve el colegio y una caja gris sobre gris no dice nada.
        background:
          'radial-gradient(120% 80% at 50% -10%, var(--ae-primario-fondo), var(--ae-fondo) 60%)',
      }}
    >
      <Card sx={{ maxWidth: ancho, width: '100%' }}>
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Stack spacing={3}>
            <Stack spacing={1.5} alignItems="flex-start">
              <Marca tamano={44} conNombre />
              <Typography variant="h3" component="h1">
                {titulo}
              </Typography>
              {descripcion ? (
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {descripcion}
                </Typography>
              ) : null}
            </Stack>
            {children}
            {pie ? (
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                {pie}
              </Typography>
            ) : null}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
