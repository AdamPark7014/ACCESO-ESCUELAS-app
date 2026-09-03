'use client';

import * as React from 'react';
import { Card, CardContent, Stack, Typography } from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

export default function AulaPage() {
  const yo = useUsuario();
  const [cursos, setCursos] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (!yo?.tenantId) return;
    api.escuela.cursos(yo.tenantId).then(setCursos).catch(() => setCursos([]));
  }, [yo?.tenantId]);

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Aula</Typography>
      <Typography variant="body2" color="text.secondary">
        LMS propio: cursos, tareas y entregas. No es un wrapper de Google Classroom.
      </Typography>
      {cursos.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Sin cursos todavía. POST /api/tenants/:id/cursos para el primer grupo.
            </Typography>
          </CardContent>
        </Card>
      )}
      {cursos.map((c) => (
        <Card key={c.id} variant="outlined">
          <CardContent>
            <Typography variant="h6">{c.nombre}</Typography>
            <Typography variant="body2">
              {c.grupo?.nombre} · {c.tareas?.length ?? 0} tareas
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
