'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA'] as const;
type Nivel = (typeof NIVELES)[number];
type Veredicto = { permitido: boolean; motivo?: string };

export default function AlumnosPage() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? '';
  const puedeCrear = yo?.rol !== 'TUTOR' && yo?.rol !== 'RECEPCION';

  const [lista, setLista] = React.useState<any[]>([]);
  const [familias, setFamilias] = React.useState<any[]>([]);
  const [grupos, setGrupos] = React.useState<any[]>([]);
  const [veredictos, setVeredictos] = React.useState<Record<string, Veredicto>>({});

  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  const [nombre, setNombre] = React.useState('');
  const [hctPersonId, setHctPersonId] = React.useState('');
  const [familiaId, setFamiliaId] = React.useState('');
  const [grupoId, setGrupoId] = React.useState('');
  const [nivel, setNivel] = React.useState<Nivel>('PRIMARIA');
  const [credencialAlterna, setCredencialAlterna] = React.useState(false);

  React.useEffect(() => {
    setCredencialAlterna(nivel === 'PREESCOLAR');
  }, [nivel]);

  const recargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const [alumnos, fams, grps] = await Promise.all([
        api.escuela.alumnos(tenantId),
        api.escuela.familias(tenantId).catch(() => [] as any[]),
        api.escuela.grupos(tenantId).catch(() => [] as any[]),
      ]);
      setLista(alumnos);
      setFamilias(fams);
      setGrupos(grps);

      const vs: Record<string, Veredicto> = {};
      await Promise.all(
        alumnos.map(async (al: any) => {
          try {
            vs[al.id] = await api.escuela.consentimientoFacial(tenantId, al.id);
          } catch {
            vs[al.id] = { permitido: false, motivo: 'sin_veredicto' };
          }
        }),
      );
      setVeredictos(vs);
    } catch (e) {
      setError((e as Error).message);
      setLista([]);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  React.useEffect(() => {
    recargar().catch(() => undefined);
  }, [recargar]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !puedeCrear) return;
    setError(null);
    setOk(null);
    setEnviando(true);
    try {
      await api.escuela.crearAlumno(tenantId, {
        nombre,
        hctPersonId,
        familiaId,
        grupoId: grupoId || undefined,
        nivel,
        credencialAlterna,
      });
      setNombre('');
      setHctPersonId('');
      setFamiliaId('');
      setGrupoId('');
      setNivel('PRIMARIA');
      setCredencialAlterna(false);
      setOk('Alumno creado. El rostro se enrola en Acceso tras el consentimiento del tutor.');
      await recargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        alignItems={{ sm: 'center' }}
        justifyContent="space-between"
      >
        <Typography variant="h4">Alumnos</Typography>
        <Button component={Link} href="/acceso" variant="outlined" size="small">
          Ir a Acceso (enrolar)
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">
        El rostro vive en Hik-Connect for Teams. Aquí solo el personId, el grupo y el
        consentimiento del tutor.
      </Typography>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {ok && (
        <Alert severity="success" onClose={() => setOk(null)}>
          {ok}
        </Alert>
      )}

      {puedeCrear && (
        <Card variant="outlined" component="form" onSubmit={crear}>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6">Alta de alumno</Typography>
              <TextField
                label="Nombre"
                required
                fullWidth
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
              <TextField
                label="HCT personId"
                required
                fullWidth
                value={hctPersonId}
                onChange={(e) => setHctPersonId(e.target.value)}
                helperText="Identificador de persona en Hik-Connect for Teams"
              />
              <TextField
                select
                label="Familia"
                required
                fullWidth
                value={familiaId}
                onChange={(e) => setFamiliaId(e.target.value)}
              >
                {familias.length === 0 && (
                  <MenuItem value="" disabled>
                    Sin familias — créalas en Familias
                  </MenuItem>
                )}
                {familias.map((f) => (
                  <MenuItem key={f.id} value={f.id}>
                    {f.nombre}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Grupo (opcional)"
                fullWidth
                value={grupoId}
                onChange={(e) => setGrupoId(e.target.value)}
              >
                <MenuItem value="">Sin grupo</MenuItem>
                {grupos.map((g) => (
                  <MenuItem key={g.id} value={g.id}>
                    {g.nombre}
                    {g.ciclo?.nombre ? ` · ${g.ciclo.nombre}` : ''}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Nivel"
                required
                fullWidth
                value={nivel}
                onChange={(e) => setNivel(e.target.value as Nivel)}
              >
                {NIVELES.map((n) => (
                  <MenuItem key={n} value={n}>
                    {n}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={credencialAlterna}
                    onChange={(e) => setCredencialAlterna(e.target.checked)}
                  />
                }
                label="Credencial alterna (QR/tarjeta) — recomendada en preescolar"
              />
              <Button type="submit" variant="contained" disabled={enviando || !familiaId}>
                {enviando ? 'Guardando…' : 'Crear alumno'}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {cargando && (
        <Stack alignItems="center" py={4}>
          <CircularProgress size={28} />
        </Stack>
      )}

      {!cargando && lista.length === 0 && !error && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Aún no hay alumnos
              {puedeCrear
                ? '. Usa el formulario de arriba tras crear la familia.'
                : '.'}
            </Typography>
          </CardContent>
        </Card>
      )}

      {!cargando &&
        lista.map((a) => {
          const v = veredictos[a.id];
          return (
            <Card key={a.id} variant="outlined">
              <CardContent>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="h6">{a.persona?.nombre ?? a.id}</Typography>
                    <Chip size="small" label={a.nivel} />
                    {a.credencialAlterna && (
                      <Chip size="small" color="info" label="Credencial alterna" />
                    )}
                    <Chip
                      size="small"
                      color={v?.permitido ? 'success' : 'default'}
                      label={
                        v?.permitido
                          ? 'Consentimiento facial OK'
                          : `Facial: ${v?.motivo ?? '…'}`
                      }
                    />
                  </Stack>
                  <Typography variant="body2">
                    {a.familia?.nombre ? `${a.familia.nombre} · ` : ''}
                    grupo {a.grupo?.nombre ?? 'sin grupo'} · HCT {a.persona?.hctPersonId}
                  </Typography>
                  <Button
                    component={Link}
                    href="/acceso"
                    size="small"
                    sx={{ alignSelf: 'flex-start' }}
                  >
                    Enrolar en Acceso
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          );
        })}
    </Stack>
  );
}
