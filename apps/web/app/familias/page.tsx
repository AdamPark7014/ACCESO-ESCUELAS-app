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

export default function FamiliasPage() {
  const yo = useUsuario();
  const esTutor = yo?.rol === 'TUTOR';
  const puedeCrear =
    yo?.rol === 'ADMIN' ||
    yo?.rol === 'DIRECTOR' ||
    yo?.rol === 'OPERADOR' ||
    yo?.rol === 'SUPER_ADMIN';

  const [familias, setFamilias] = React.useState<any[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);

  const [nombreFam, setNombreFam] = React.useState('');
  const [familiaId, setFamiliaId] = React.useState('');
  const [nombreTutor, setNombreTutor] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [telefono, setTelefono] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [tutorId, setTutorId] = React.useState('');
  const [alumnoId, setAlumnoId] = React.useState('');
  const [parentesco, setParentesco] = React.useState('padre');

  const recargar = React.useCallback(() => {
    if (!yo?.tenantId) return;
    api.escuela
      .familias(yo.tenantId)
      .then(setFamilias)
      .catch((e) => setError((e as Error).message));
  }, [yo?.tenantId]);

  React.useEffect(recargar, [recargar]);

  const familiaSel = familias.find((f) => f.id === familiaId);

  async function crearFamilia(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId) return;
    setError(null);
    setOk(null);
    try {
      await api.escuela.crearFamilia(yo.tenantId, { nombre: nombreFam });
      setNombreFam('');
      setOk('Familia creada.');
      recargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function crearTutor(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !familiaId) return;
    setError(null);
    setOk(null);
    try {
      await api.escuela.crearTutor(yo.tenantId, familiaId, {
        nombre: nombreTutor,
        email,
        telefono: telefono || undefined,
        password,
      });
      setNombreTutor('');
      setEmail('');
      setTelefono('');
      setPassword('');
      setOk('Tutor creado con usuario TUTOR y contraseña temporal.');
      recargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function vincular(e: React.FormEvent) {
    e.preventDefault();
    if (!yo?.tenantId || !familiaId) return;
    setError(null);
    setOk(null);
    try {
      await api.escuela.vincularTutorAlumno(yo.tenantId, familiaId, {
        tutorId,
        alumnoId,
        parentesco,
      });
      setOk('Tutor vinculado al alumno.');
      recargar();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (esTutor) {
    return (
      <Alert severity="info">
        El alta de familias es para el personal del plantel. Usa el menú Familia para ver a tus
        hijos.
      </Alert>
    );
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Familias</Typography>
      <Typography variant="body2" color="text.secondary">
        Crea la familia, luego el tutor (cuenta TUTOR con contraseña temporal) y vincúlalo al
        alumno. El alumno se da de alta en Alumnos / POST alumnos con el mismo familiaId.
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}
      {ok && <Alert severity="success">{ok}</Alert>}

      {puedeCrear && (
        <Card variant="outlined">
          <CardContent>
            <Stack component="form" spacing={2} onSubmit={crearFamilia}>
              <Typography variant="h6">Nueva familia</Typography>
              <TextField
                label="Nombre"
                required
                value={nombreFam}
                onChange={(e) => setNombreFam(e.target.value)}
              />
              <Button type="submit" variant="contained">
                Crear familia
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {puedeCrear && (
        <Card variant="outlined">
          <CardContent>
            <Stack component="form" spacing={2} onSubmit={crearTutor}>
              <Typography variant="h6">Nuevo tutor</Typography>
              <TextField
                select
                label="Familia"
                required
                value={familiaId}
                onChange={(e) => {
                  setFamiliaId(e.target.value);
                  setTutorId('');
                  setAlumnoId('');
                }}
              >
                {familias.map((f) => (
                  <MenuItem key={f.id} value={f.id}>
                    {f.nombre}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Nombre"
                required
                value={nombreTutor}
                onChange={(e) => setNombreTutor(e.target.value)}
              />
              <TextField
                label="Correo"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <TextField
                label="Teléfono"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
              />
              <TextField
                label="Contraseña temporal"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" variant="contained" disabled={!familiaId}>
                Crear tutor y usuario
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {puedeCrear && (
        <Card variant="outlined">
          <CardContent>
            <Stack component="form" spacing={2} onSubmit={vincular}>
              <Typography variant="h6">Vincular tutor y alumno</Typography>
              <TextField
                select
                label="Familia"
                required
                value={familiaId}
                onChange={(e) => {
                  setFamiliaId(e.target.value);
                  setTutorId('');
                  setAlumnoId('');
                }}
              >
                {familias.map((f) => (
                  <MenuItem key={f.id} value={f.id}>
                    {f.nombre}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Tutor"
                required
                value={tutorId}
                onChange={(e) => setTutorId(e.target.value)}
                disabled={!familiaSel}
              >
                {(familiaSel?.tutores ?? []).map((t: any) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.nombre} ({t.email})
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Alumno"
                required
                value={alumnoId}
                onChange={(e) => setAlumnoId(e.target.value)}
                disabled={!familiaSel}
              >
                {(familiaSel?.alumnos ?? []).map((a: any) => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.persona?.nombre ?? a.id}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Parentesco"
                required
                value={parentesco}
                onChange={(e) => setParentesco(e.target.value)}
              />
              <Button type="submit" variant="contained" disabled={!tutorId || !alumnoId}>
                Vincular
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {familias.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">Aún no hay familias en este plantel.</Typography>
          </CardContent>
        </Card>
      )}

      {familias.map((f) => (
        <Card key={f.id} variant="outlined">
          <CardContent>
            <Typography variant="h6">{f.nombre}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              familiaId {f.id} — úsalo al crear alumnos (POST /tenants/:id/alumnos).
            </Typography>
            <Typography variant="subtitle2">Tutores</Typography>
            {(f.tutores ?? []).length === 0 && (
              <Typography variant="body2" color="text.secondary">
                Sin tutores.
              </Typography>
            )}
            {(f.tutores ?? []).map((t: any) => (
              <Typography key={t.id} variant="body2">
                {t.nombre} · {t.email}
                {t.usuario ? ` · usuario ${t.usuario.rol}` : ' · sin usuario'}
              </Typography>
            ))}
            <Typography variant="subtitle2" sx={{ mt: 1 }}>
              Alumnos
            </Typography>
            {(f.alumnos ?? []).length === 0 && (
              <Typography variant="body2" color="text.secondary">
                Sin alumnos. Créalos con familiaId de esta familia.
              </Typography>
            )}
            {(f.alumnos ?? []).map((a: any) => (
              <Typography key={a.id} variant="body2">
                {a.persona?.nombre ?? a.id} · {a.nivel}
              </Typography>
            ))}
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
