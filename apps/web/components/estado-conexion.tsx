'use client';

import * as React from 'react';
import { Alert, AlertTitle, Chip, Stack } from '@mui/material';
import { api, type Conexion } from '../lib/api';

export function EstadoConexion() {
  const [conexion, setConexion] = React.useState<Conexion | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    api.conexion().then(setConexion).catch((e) => setError(e.message));
  }, []);

  if (error) {
    return (
      <Alert severity="error">
        <AlertTitle>Sin conexión con Hikvision</AlertTitle>
        {error}
      </Alert>
    );
  }

  if (!conexion) return <Alert severity="info">Probando la conexión…</Alert>;

  if (!conexion.configurado) {
    return (
      <Alert severity="warning">
        <AlertTitle>Faltan credenciales</AlertTitle>
        Llena <code>HCT_APP_KEY</code> y <code>HCT_SECRET_KEY</code> en el <code>.env</code> de
        la raíz. Se generan en el portal HCT: Team Management → Team Configuration → API
        Integration.
      </Alert>
    );
  }

  return (
    <Alert severity="success">
      <AlertTitle>Conectado</AlertTitle>
      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', gap: 1 }}>
        <Chip size="small" label={conexion.areaDomain} />
        <Chip size="small" variant="outlined" label={`usuario ${conexion.userId}`} />
        <Chip
          size="small"
          variant="outlined"
          label={`token se renueva ${new Date(conexion.tokenRenuevaEn!).toLocaleString('es-MX')}`}
        />
      </Stack>
    </Alert>
  );
}
