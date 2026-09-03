'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export default function CalendarioPage() {
  const yo = useUsuario();
  const esTutor = yo?.rol === 'TUTOR';
  const puedeCrear =
    yo?.rol === 'ADMIN' ||
    yo?.rol === 'DIRECTOR' ||
    yo?.rol === 'DOCENTE' ||
    yo?.rol === 'SUPER_ADMIN';

  const [eventos, setEventos] = React.useState<any[]>([]);
  const [cursos, setCursos] = React.useState<any[]>([]);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [titulo, setTitulo] = React.useState('');
  const [inicia, setInicia] = React.useState('');
  const [termina, setTermina] = React.useState('');
  const [cursoId, setCursoId] = React.useState('');

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const lista = await api.escuela.calendario(yo.tenantId);
      setEventos(lista);
      if (puedeCrear) {
        setCursos(await api.escuela.cursos(yo.tenantId).catch(() => []));
      }
    } catch (e) {
      setEventos([]);
      setError((e as Error).message || 'No se pudo cargar el calendario');
    } finally {
      setCargando(false);
    }
  }, [yo?.tenantId, puedeCrear]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !titulo.trim() || !inicia || !termina) return;
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await api.escuela.crearEvento(yo.tenantId, {
        titulo: titulo.trim(),
        inicia: new Date(inicia).toISOString(),
        termina: new Date(termina).toISOString(),
        cursoId: cursoId || undefined,
      });
      setOk('Evento creado');
      setTitulo('');
      setInicia('');
      setTermina('');
      setCursoId('');
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Calendario escolar</Typography>
      <Typography variant="body2" color="text.secondary">
        Eventos del colegio (reuniones, entregas, festivos). Lectura para staff y tutores;
        solo staff puede crear.
      </Typography>

      {cargando && (
        <Stack direction="row" spacing={1} alignItems="center">
          <CircularProgress size={22} />
          <Typography color="text.secondary">Cargando eventos…</Typography>
        </Stack>
      )}

      {error && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {ok && <Alert severity="success">{ok}</Alert>}

      {esTutor && (
        <Alert severity="info">Vista de solo lectura. Pide a dirección o a un docente si falta un evento.</Alert>
      )}

      {puedeCrear && (
        <Card variant="outlined" component="form" onSubmit={(e) => void crear(e)}>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography variant="h6">Nuevo evento</Typography>
              <TextField
                label="Título"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                fullWidth
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  label="Inicia"
                  type="datetime-local"
                  required
                  value={inicia}
                  onChange={(e) => setInicia(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
                <TextField
                  label="Termina"
                  type="datetime-local"
                  required
                  value={termina}
                  onChange={(e) => setTermina(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
              </Stack>
              <TextField
                select
                label="Curso (opcional)"
                value={cursoId}
                onChange={(e) => setCursoId(e.target.value)}
                fullWidth
              >
                <MenuItem value="">Todos / general</MenuItem>
                {cursos.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.nombre}
                    {c.grupo?.nombre ? ` · ${c.grupo.nombre}` : ''}
                  </MenuItem>
                ))}
              </TextField>
              <Button type="submit" variant="contained" disabled={busy}>
                Crear evento
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {!cargando && !error && eventos.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              No hay eventos en el calendario todavía.
            </Typography>
          </CardContent>
        </Card>
      )}

      {!cargando &&
        eventos.map((ev) => (
          <Card key={ev.id} variant="outlined">
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="h6">{ev.titulo}</Typography>
                {ev.curso?.nombre && (
                  <Chip size="small" variant="outlined" label={ev.curso.nombre} />
                )}
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {fmt(ev.inicia)} → {fmt(ev.termina)}
              </Typography>
            </CardContent>
          </Card>
        ))}
    </Stack>
  );
}
