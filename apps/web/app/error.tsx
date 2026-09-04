'use client';

import * as React from 'react';
import { Button, Card, CardContent, Stack, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import Link from 'next/link';
import { EstadoError } from '../components/ui';

/**
 * Lo que se ve cuando una pantalla revienta de verdad (un `throw` que nadie
 * atrapó, no un error de la API).
 *
 * Se renderiza DENTRO del layout, así que el menú sigue ahí y el usuario puede
 * irse a otra parte en vez de quedarse en una pantalla en blanco. Eso es la
 * mitad del valor de este archivo; la otra mitad es `reset()`, que reintenta
 * el árbol sin recargar la página entera.
 *
 * `digest` es lo único que Next deja pasar al cliente de un error del
 * servidor: es la referencia que hay que apuntar para buscarlo en el log.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    // Sin esto, en producción el error solo existe en el log del servidor y
    // quien está mirando la pantalla no puede aportar nada al ticket.
    console.error('[panel] error no atrapado:', error);
  }, [error]);

  return (
    <Stack spacing={3}>
      <Typography variant="h2" component="h1">
        Esta pantalla falló
      </Typography>
      <EstadoError error={error} onReintentar={reset} />

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              El fallo es del panel, no de tus datos: nada de lo que estuvieras viendo se
              ha perdido ni se ha guardado a medias. Puedes reintentar aquí mismo o irte a
              otra parte del menú.
            </Typography>
            {error.digest && (
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Referencia para soporte: <code>{error.digest}</code>
              </Typography>
            )}
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button variant="contained" startIcon={<RefreshIcon />} onClick={reset}>
                Reintentar
              </Button>
              <Button variant="outlined" component={Link} href="/" startIcon={<HomeIcon />}>
                Ir al panel
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
