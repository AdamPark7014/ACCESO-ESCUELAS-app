'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

export default function AsistenciaPage() {
  const yo = useUsuario();
  const [marcajes, setMarcajes] = React.useState<any[]>([]);
  const [fecha, setFecha] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    setError(null);
    try {
      const lista = await api.escuela.asistencia(yo.tenantId, fecha);
      setMarcajes(lista);
    } catch (e) {
      setMarcajes([]);
      setError((e as Error).message);
    }
  }, [yo?.tenantId, fecha]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function proyectar() {
    if (!yo?.tenantId) return;
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await api.escuela.proyectarAsistencia(yo.tenantId);
      setOk('Eventos proyectados a asistencia escolar');
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Asistencia</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {ok && <Alert severity="success">{ok}</Alert>}
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
        <TextField
          type="date"
          size="small"
          label="Fecha"
          InputLabelProps={{ shrink: true }}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
        <Button variant="outlined" disabled={!yo?.tenantId || busy} onClick={() => void cargar()}>
          Recargar
        </Button>
        <Button
          variant="contained"
          disabled={!yo?.tenantId || busy}
          onClick={() => void proyectar()}
        >
          Proyectar eventos HCT a asistencia
        </Button>
      </Stack>
      {marcajes.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Sin marcajes para {fecha}. El seed deja un EventoAcceso de entrada hoy; usa
              «Proyectar» para convertirlo en asistencia. El worker HCT (polling 500 ms) alimenta
              más eventos cuando hay AK/SK.
            </Typography>
          </CardContent>
        </Card>
      )}
      {marcajes.map((m) => (
        <Card key={m.id} variant="outlined">
          <CardContent>
            <Typography>
              {m.alumno?.persona?.nombre} · {m.sentido} ·{' '}
              {new Date(m.ocurrioEn).toLocaleTimeString('es-MX')}
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
