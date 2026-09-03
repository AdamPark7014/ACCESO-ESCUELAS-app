'use client';

import * as React from 'react';
import { Card, CardContent, Stack, Typography } from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

export default function AlumnosPage() {
  const yo = useUsuario();
  const [lista, setLista] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (!yo?.tenantId) return;
    api.escuela.alumnos(yo.tenantId).then(setLista).catch(() => setLista([]));
  }, [yo?.tenantId]);

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Alumnos</Typography>
      <Typography variant="body2" color="text.secondary">
        El rostro vive en Hik-Connect for Teams. Aquí solo el personId, el grupo y el
        consentimiento del tutor.
      </Typography>
      {lista.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Aún no hay alumnos. Créalos con POST /api/tenants/:id/alumnos después del
              consentimiento.
            </Typography>
          </CardContent>
        </Card>
      )}
      {lista.map((a) => (
        <Card key={a.id} variant="outlined">
          <CardContent>
            <Typography variant="h6">{a.persona?.nombre ?? a.id}</Typography>
            <Typography variant="body2">
              {a.nivel} · grupo {a.grupo?.nombre ?? 'sin grupo'} · HCT {a.persona?.hctPersonId}
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
