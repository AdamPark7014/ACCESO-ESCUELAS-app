'use client';

import * as React from 'react';
import { Box, Button, Card, Chip, Stack, Typography } from '@mui/material';
import { Iniciales } from '../../../components/ui';
import type { UsuarioDelPanel } from '../../../lib/api';
import { ROL } from './roles';
import { EntradaDeCuenta } from './estado-invitacion';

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
  // De 25 en 25: con 400 cuentas la página medía 14 000 px en el teléfono.
  const [cuantas, setCuantas] = React.useState(25);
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
    <Card>
      <Box component="ul" aria-label="Cuentas del panel" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {filas.slice(0, cuantas).map((u, i) => (
          <Box component="li" key={u.id} sx={{ px: 2, py: 1.5, borderTop: i ? '1px solid var(--ae-borde)' : 'none', color: u.activo ? 'inherit' : 'var(--ae-texto-suave)' }}>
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
                  variant="body2"
                  component="p"
                  title={u.email}
                  sx={{ color: 'var(--ae-texto-suave)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {u.email}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75, flexWrap: 'wrap', rowGap: 0.5 }}>
                  <Chip size="small" variant="outlined" label={ROL[u.rol].etiqueta} />
                  {u.activo ? (
                    <EntradaDeCuenta u={u} />
                  ) : (
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      Sin acceso
                    </Typography>
                  )}
                </Stack>
              </Box>
            </Stack>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1, pl: 6 }}>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                {controlAcceso(u)}
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {u.activo ? 'Puede entrar' : 'Desactivada'}
                </Typography>
              </Stack>
              {acciones(u)}
            </Stack>
          </Box>
        ))}
      </Box>
      {filas.length > cuantas && (
        <Box sx={{ p: 1.5, borderTop: '1px solid var(--ae-borde)' }}>
          <Button fullWidth variant="outlined" onClick={() => setCuantas((n) => n + 25)}>
            Mostrar {Math.min(25, filas.length - cuantas)} más de {filas.length - cuantas}
          </Button>
        </Box>
      )}
    </Card>
  );
}
