'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { api } from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';

export default function FamiliaAvisosPage() {
  const yo = useUsuario();
  const [lista, setLista] = React.useState<any[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    setLista(await api.familia.notificaciones(yo.tenantId));
  }, [yo?.tenantId]);

  React.useEffect(() => {
    cargar().catch((e) => setError((e as Error).message));
  }, [cargar]);

  async function leer(id: string) {
    if (!yo?.tenantId) return;
    try {
      await api.familia.marcarLeida(yo.tenantId, id);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h4">Avisos</Typography>
        <Button component={Link} href="/familia" variant="outlined">
          Volver a familia
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {lista.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">No tienes avisos por ahora.</Typography>
          </CardContent>
        </Card>
      )}
      {lista.map((n) => (
        <Card key={n.id} variant="outlined">
          <CardContent>
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h6">{n.titulo}</Typography>
                <Chip size="small" label={n.tipo} />
                {n.leidaEn ? (
                  <Chip size="small" color="success" label="Leído" />
                ) : (
                  <Chip size="small" color="warning" label="Nuevo" />
                )}
              </Stack>
              <Typography variant="body2">{n.cuerpo}</Typography>
              <Typography variant="caption" color="text.secondary">
                {new Date(n.creadoEn).toLocaleString('es-MX')}
              </Typography>
              {!n.leidaEn && (
                <Button size="small" variant="contained" onClick={() => leer(n.id)} sx={{ alignSelf: 'flex-start' }}>
                  Marcar como leído
                </Button>
              )}
            </Stack>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
