'use client';

import * as React from 'react';
import { Card, CardContent, Stack, Typography, Alert } from '@mui/material';

export default function Visitas() {
  return (
    <Stack spacing={3}>
      <Typography variant="h4">Visitas</Typography>

      <Alert severity="info">
        El QR lo genera HCT y se empuja solo a las puertas del nivel de acceso que elijas.
        Esta pantalla es el punto de partida: conéctala a{' '}
        <code>POST /api/tenants/&lt;tenantId&gt;/visitas</code>.
      </Alert>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="body2" color="text.secondary">
            El endpoint devuelve <code>qrBase64</code> y un <code>respaldoPin</code> por si el
            lector falla. El QR no se guarda en la base: es una credencial de acceso y se puede
            volver a pedir a HCT cuando haga falta.
          </Typography>
        </CardContent>
      </Card>
    </Stack>
  );
}
