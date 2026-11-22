'use client';

import * as React from 'react';
import { Box, Card, Chip, Divider, Stack, Typography } from '@mui/material';
import { Iniciales } from '../../../components/ui';
import type { UsuarioDelPanel } from '../../../lib/api';
import { ROL, ultimoAccesoLegible } from './roles';

/**
 * Las cuentas en el teléfono: una tarjeta por persona con lo mismo que la
 * tabla —rol, última entrada, interruptor de acceso y gestión—, sin
 * desplazamiento lateral. Los controles los arma la página para que las
 * reglas (`puedeUsuario`) vivan en un solo lugar.
 */
export function TarjetasUsuarios({
  filas,
  yoId,
  controlAcceso,
  acciones,
  vacio,
}: {
  filas: readonly UsuarioDelPanel[];
  yoId: string | null;
  controlAcceso: (u: UsuarioDelPanel) => React.ReactNode;
  acciones: (u: UsuarioDelPanel) => React.ReactNode;
  vacio: string;
}) {
  if (filas.length === 0) {
    return (
      <Card>
        <Box sx={{ p: 2 }}>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {vacio}
          </Typography>
        </Box>
      </Card>
    );
  }
  return (
    <Card component="ul" aria-label="Cuentas del panel" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      <Stack divider={<Divider component="li" aria-hidden />}>
        {filas.map((u) => (
          <Box component="li" key={u.id} sx={{ px: 2, py: 1.5, opacity: u.activo ? 1 : 0.75 }}>
            <Stack direction="row" spacing={1.25} alignItems="flex-start">
              <Iniciales nombre={u.nombre} tamano={36} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
                    {u.nombre}
                  </Typography>
                  {u.id === yoId && <Chip size="small" label="tú" />}
                </Stack>
                <Typography
                  variant="caption"
                  component="p"
                  sx={{ color: 'var(--ae-texto-tenue)', overflowWrap: 'anywhere' }}
                >
                  {u.email}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75, flexWrap: 'wrap', rowGap: 0.5 }}>
                  <Chip size="small" variant="outlined" label={ROL[u.rol].etiqueta} />
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                    {u.activo ? ultimoAccesoLegible(u.ultimoAcceso) : 'Sin acceso'}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1, pl: 6 }}>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                {controlAcceso(u)}
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {u.activo ? 'Puede entrar' : 'Desactivada'}
                </Typography>
              </Stack>
              {acciones(u)}
            </Stack>
          </Box>
        ))}
      </Stack>
    </Card>
  );
}
