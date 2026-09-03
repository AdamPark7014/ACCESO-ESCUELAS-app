'use client';

import * as React from 'react';
import { Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

export default function AsistenciaPage() {
  const yo = useUsuario();
  const [marcajes, setMarcajes] = React.useState<any[]>([]);
  const fecha = new Date().toISOString().slice(0, 10);

  async function cargar() {
    if (!yo?.tenantId) return;
    const lista = await api.escuela.asistencia(yo.tenantId, fecha);
    setMarcajes(lista);
  }

  React.useEffect(() => {
    cargar().catch(() => setMarcajes([]));
  }, [yo?.tenantId]);

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Asistencia {fecha}</Typography>
      <Button
        variant="outlined"
        disabled={!yo?.tenantId}
        onClick={async () => {
          if (!yo?.tenantId) return;
          await api.escuela.proyectarAsistencia(yo.tenantId);
          await cargar();
        }}
      >
        Proyectar eventos HCT a asistencia
      </Button>
      {marcajes.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Sin marcajes. El worker de HCT (polling 500 ms) guarda EventoAcceso; este
              botón los convierte en asistencia escolar.
            </Typography>
          </CardContent>
        </Card>
      )}
      {marcajes.map((m) => (
        <Card key={m.id} variant="outlined">
          <CardContent>
            <Typography>
              {m.alumno?.persona?.nombre} · {m.sentido} · {new Date(m.ocurrioEn).toLocaleTimeString()}
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
