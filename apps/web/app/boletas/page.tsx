'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

type EntradaSnapshot = {
  cursoId: string;
  cursoNombre: string;
  valor: number;
  comentario?: string;
};

const AVISO_SEP = 'No afirma certificación ni formato oficial SEP.';

export default function BoletasPage() {
  const yo = useUsuario();
  const esTutor = yo?.rol === 'TUTOR';
  const puedeEditar =
    yo?.rol === 'DOCENTE' ||
    yo?.rol === 'ADMIN' ||
    yo?.rol === 'DIRECTOR' ||
    yo?.rol === 'SUPER_ADMIN';
  const puedePublicar =
    yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';

  const [alumnos, setAlumnos] = React.useState<any[]>([]);
  const [cursos, setCursos] = React.useState<any[]>([]);
  const [boletas, setBoletas] = React.useState<any[]>([]);
  const [califs, setCalifs] = React.useState<any[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);

  const [alumnoId, setAlumnoId] = React.useState('');
  const [cursoId, setCursoId] = React.useState('');
  const [periodo, setPeriodo] = React.useState('P1');
  const [valor, setValor] = React.useState('8');
  const [comentario, setComentario] = React.useState('');
  const [cicloId, setCicloId] = React.useState('');
  const [periodoPub, setPeriodoPub] = React.useState('P1');

  React.useEffect(() => {
    if (!yo?.tenantId) return;
    const tid = yo.tenantId;
    api.escuela
      .boletas(tid)
      .then(setBoletas)
      .catch(() => setBoletas([]));
    if (!esTutor) {
      api.escuela
        .alumnos(tid)
        .then((lista) => {
          setAlumnos(lista);
          const ciclo = lista.find((a: any) => a.grupo?.cicloId)?.grupo?.cicloId;
          if (ciclo) setCicloId(ciclo);
        })
        .catch(() => setAlumnos([]));
      api.escuela.cursos(tid).then(setCursos).catch(() => setCursos([]));
    }
  }, [yo?.tenantId, esTutor]);

  React.useEffect(() => {
    if (!yo?.tenantId || !alumnoId || esTutor) return;
    api.escuela
      .calificaciones(yo.tenantId, alumnoId)
      .then(setCalifs)
      .catch(() => setCalifs([]));
  }, [yo?.tenantId, alumnoId, esTutor]);

  async function guardarCalificacion(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId) return;
    setError(null);
    setOk(null);
    try {
      await api.escuela.upsertCalificacion(yo.tenantId, {
        alumnoId,
        cursoId,
        periodo,
        valor: Number(valor),
        comentario: comentario || undefined,
      });
      setOk('Calificación guardada');
      setCalifs(await api.escuela.calificaciones(yo.tenantId, alumnoId));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function publicar() {
    if (!yo?.tenantId || !cicloId) return;
    setError(null);
    setOk(null);
    try {
      const r = await api.escuela.publicarBoletas(yo.tenantId, cicloId, periodoPub);
      setOk(`Se publicaron ${r.total} boletas`);
      setBoletas(await api.escuela.boletas(yo.tenantId));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Boletas y calificaciones</Typography>
      <Typography variant="body2" color="text.secondary">
        {AVISO_SEP}
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}
      {ok && <Alert severity="success">{ok}</Alert>}

      {puedeEditar && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6" sx={{ mb: 2 }}>
              Captura de calificaciones
            </Typography>
            <form onSubmit={guardarCalificacion}>
              <Stack spacing={2}>
                <TextField
                  select
                  label="Alumno"
                  value={alumnoId}
                  onChange={(e) => setAlumnoId(e.target.value)}
                  required
                  fullWidth
                >
                  {alumnos.map((a) => (
                    <MenuItem key={a.id} value={a.id}>
                      {a.persona?.nombre ?? a.id}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  label="Curso"
                  value={cursoId}
                  onChange={(e) => setCursoId(e.target.value)}
                  required
                  fullWidth
                >
                  {cursos.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.nombre}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="Periodo"
                  value={periodo}
                  onChange={(e) => setPeriodo(e.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  label="Calificación"
                  type="number"
                  inputProps={{ step: 0.1, min: 0, max: 10 }}
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  label="Comentario"
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  fullWidth
                />
                <Button type="submit" variant="contained" disabled={!alumnoId || !cursoId}>
                  Guardar
                </Button>
              </Stack>
            </form>

            {califs.length > 0 && (
              <Stack spacing={1} sx={{ mt: 3 }}>
                <Typography variant="subtitle1">Calificaciones del alumno</Typography>
                {califs.map((c) => (
                  <Typography key={c.id} variant="body2">
                    {c.periodo} · {c.curso?.nombre ?? c.cursoId}: {c.valor}
                  </Typography>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      )}

      {puedePublicar && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6" sx={{ mb: 2 }}>
              Publicar boletas del periodo
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="ID ciclo escolar"
                value={cicloId}
                onChange={(e) => setCicloId(e.target.value)}
                fullWidth
              />
              <TextField
                label="Periodo"
                value={periodoPub}
                onChange={(e) => setPeriodoPub(e.target.value)}
                fullWidth
              />
              <Button variant="contained" onClick={publicar} disabled={!cicloId}>
                Publicar
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Typography variant="h6">{esTutor ? 'Boletas publicadas' : 'Boletas'}</Typography>
      {boletas.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              {esTutor
                ? 'Aún no hay boletas publicadas para tus hijos.'
                : 'Sin boletas todavía. Captura calificaciones y publícalas por periodo.'}
            </Typography>
          </CardContent>
        </Card>
      )}
      {boletas.map((b) => {
        const entradas = (Array.isArray(b.snapshot) ? b.snapshot : []) as EntradaSnapshot[];
        return (
          <Card key={b.id} variant="outlined">
            <CardContent>
              <Typography variant="h6">
                {b.alumno?.persona?.nombre ?? b.alumnoId} · {b.periodo}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {b.ciclo?.nombre ?? b.cicloId}
                {!esTutor && ` · ${b.publicada ? 'publicada' : 'borrador'}`}
              </Typography>
              {entradas.map((e) => (
                <Typography key={`${b.id}-${e.cursoId}`} variant="body2">
                  {e.cursoNombre}: {e.valor}
                </Typography>
              ))}
              {entradas.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Sin calificaciones en el snapshot.
                </Typography>
              )}
            </CardContent>
          </Card>
        );
      })}
    </Stack>
  );
}
