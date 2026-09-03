'use client';

import * as React from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Box,
  MenuItem,
  Snackbar,
  Alert,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import {
  api,
  esProhibido,
  type Conexion,
  type Sitio,
} from '../lib/api';
import { useUsuario } from '../components/sesion-guard';

type Resumen = {
  alumnos: number;
  tutores: number;
  cargosPendientes: number;
  marcajesHoy: number;
};

async function oNulo<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (esProhibido(e)) return null;
    throw e;
  }
}

export default function Panel() {
  const usuario = useUsuario();
  const puedeAbrir = usuario?.rol !== 'RECEPCION' && usuario?.rol !== 'TUTOR';
  const esTutor = usuario?.rol === 'TUTOR';
  const tenantId = usuario?.tenantId ?? '';

  const [conexion, setConexion] = React.useState<Conexion | null | undefined>(undefined);
  const [conexionError, setConexionError] = React.useState<string | null>(null);
  const [verHct, setVerHct] = React.useState(true);
  const [resumen, setResumen] = React.useState<Resumen | null>(null);
  const [nAlumnos, setNAlumnos] = React.useState<number | null>(null);
  const [nAsistencia, setNAsistencia] = React.useState<number | null>(null);
  const [nCargos, setNCargos] = React.useState<number | null>(null);
  const [sitios, setSitios] = React.useState<Sitio[]>([]);
  const [aviso, setAviso] = React.useState<{ txt: string; tipo: 'success' | 'error' } | null>(
    null,
  );
  const [pwd, setPwd] = React.useState({ actual: '', nueva: '' });
  const [pwdBusy, setPwdBusy] = React.useState(false);

  React.useEffect(() => {
    const hoy = new Date().toISOString().slice(0, 10);
    api
      .conexion()
      .then((c) => {
        setConexion(c);
        setVerHct(true);
      })
      .catch((e) => {
        if (esProhibido(e)) {
          setVerHct(false);
          setConexion(null);
          return;
        }
        setConexion(null);
        setConexionError((e as Error).message);
      });

    if (!tenantId) return;

    oNulo(api.escuela.resumen(tenantId)).then(setResumen).catch(() => setResumen(null));

    oNulo(api.escuela.alumnos(tenantId))
      .then((lista) => setNAlumnos(lista ? lista.length : null))
      .catch(() => setNAlumnos(null));

    oNulo(api.escuela.asistencia(tenantId, hoy))
      .then((lista) => setNAsistencia(lista ? lista.length : null))
      .catch(() => setNAsistencia(null));

    oNulo(api.escuela.cobranza(tenantId))
      .then((r) => {
        if (!r) {
          setNCargos(null);
          return;
        }
        setNCargos(Number(r.porEstado?.PENDIENTE ?? 0));
      })
      .catch(() => setNCargos(null));

    if (!esTutor) {
      api.sitios().then(setSitios).catch(() => setSitios([]));
    }
  }, [tenantId, esTutor]);

  async function abrir(puertaId: string, nombre: string) {
    try {
      await api.abrirPuerta([puertaId]);
      setAviso({ txt: `Se envió la apertura de ${nombre}`, tipo: 'success' });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    }
  }

  async function setSentido(puertaId: string, sentido: 'ENTRADA' | 'SALIDA') {
    try {
      const actualizada = await api.setSentidoPuerta(puertaId, sentido);
      setSitios((prev) =>
        prev.map((s) => ({
          ...s,
          puertas: s.puertas.map((p) =>
            p.id === puertaId ? { ...p, sentido: actualizada.sentido ?? sentido } : p,
          ),
        })),
      );
      setAviso({
        txt: `Puerta marcada como ${sentido === 'ENTRADA' ? 'entrada' : 'salida'}`,
        tipo: 'success',
      });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    }
  }

  async function cambiarPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdBusy(true);
    try {
      await api.cambiarPassword(pwd.actual, pwd.nueva);
      setPwd({ actual: '', nueva: '' });
      setAviso({ txt: 'Contraseña actualizada', tipo: 'success' });
    } catch (err) {
      setAviso({ txt: (err as Error).message, tipo: 'error' });
    } finally {
      setPwdBusy(false);
    }
  }

  const alumnos = nAlumnos ?? resumen?.alumnos ?? null;
  const asistenciaHoy = nAsistencia ?? resumen?.marcajesHoy ?? null;
  const cargosPendientes = nCargos ?? resumen?.cargosPendientes ?? null;

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Panel</Typography>
      {esTutor && (
        <Typography variant="body1">
          Hola{usuario?.nombre ? `, ${usuario.nombre}` : ''}. Los números de abajo son de tu
          familia.
        </Typography>
      )}

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' },
        }}
      >
        {verHct && (
          <Card variant="outlined">
            <CardContent>
              <Typography variant="overline" color="text.secondary">
                Conexión HCT
              </Typography>
              {conexionError && (
                <Alert severity="error" sx={{ mt: 1 }}>
                  {conexionError}
                </Alert>
              )}
              {!conexionError && conexion === undefined && (
                <Typography variant="body2">Probando…</Typography>
              )}
              {conexion && !conexion.configurado && (
                <Typography variant="body2">
                  El servidor no tiene sesión con Hik-Connect for Teams.
                </Typography>
              )}
              {conexion?.configurado && (
                <Stack spacing={1} sx={{ mt: 1 }}>
                  <Chip size="small" color="success" label="Conectado" />
                  {conexion.areaDomain && (
                    <Chip size="small" label={conexion.areaDomain} />
                  )}
                </Stack>
              )}
            </CardContent>
          </Card>
        )}

        {alumnos !== null && (
          <Card variant="outlined">
            <CardContent>
              <Typography variant="overline" color="text.secondary">
                Alumnos
              </Typography>
              <Typography variant="h4">{alumnos}</Typography>
            </CardContent>
          </Card>
        )}

        {asistenciaHoy !== null && (
          <Card variant="outlined">
            <CardContent>
              <Typography variant="overline" color="text.secondary">
                Asistencia hoy
              </Typography>
              <Typography variant="h4">{asistenciaHoy}</Typography>
              <Typography variant="caption" color="text.secondary">
                Marcajes del día
              </Typography>
            </CardContent>
          </Card>
        )}

        {cargosPendientes !== null && (
          <Card variant="outlined">
            <CardContent>
              <Typography variant="overline" color="text.secondary">
                Cargos pendientes
              </Typography>
              <Typography variant="h4">{cargosPendientes}</Typography>
            </CardContent>
          </Card>
        )}
      </Box>

      {esTutor && (
        <Button variant="contained" component={Link} href="/familia" sx={{ alignSelf: 'flex-start' }}>
          Ir a mi familia
        </Button>
      )}

      {puedeAbrir && sitios.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="body2" color="text.secondary">
              Todavía no hay sitios sincronizados. Usa Onboarding o Acceso para espejar el
              inventario.
            </Typography>
          </CardContent>
        </Card>
      )}

      {puedeAbrir &&
        sitios.map((s) => (
          <Card key={s.id} variant="outlined">
            <CardContent>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
                <Typography variant="h6">{s.nombre}</Typography>
                <Chip size="small" label={`${s.puertas.length} puertas`} />
              </Stack>
              <Stack spacing={1.5}>
                {s.puertas.map((p) => (
                  <Stack
                    key={p.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
                    alignItems={{ sm: 'center' }}
                    sx={{ flexWrap: 'wrap' }}
                  >
                    <Button variant="outlined" onClick={() => abrir(p.id, p.nombre)}>
                      Abrir {p.nombre}
                    </Button>
                    <TextField
                      select
                      size="small"
                      label="Sentido"
                      sx={{ minWidth: 140 }}
                      value={p.sentido === 'ENTRADA' || p.sentido === 'SALIDA' ? p.sentido : ''}
                      onChange={(e) => {
                        const v = e.target.value as 'ENTRADA' | 'SALIDA';
                        if (v === 'ENTRADA' || v === 'SALIDA') void setSentido(p.id, v);
                      }}
                    >
                      <MenuItem value="" disabled>
                        Desconocido
                      </MenuItem>
                      <MenuItem value="ENTRADA">Entrada</MenuItem>
                      <MenuItem value="SALIDA">Salida</MenuItem>
                    </TextField>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        ))}

      <Card variant="outlined" component="form" onSubmit={cambiarPassword}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Cambiar mi contraseña
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
            <TextField
              size="small"
              type="password"
              label="Actual"
              value={pwd.actual}
              onChange={(e) => setPwd((p) => ({ ...p, actual: e.target.value }))}
              required
            />
            <TextField
              size="small"
              type="password"
              label="Nueva (≥10)"
              value={pwd.nueva}
              onChange={(e) => setPwd((p) => ({ ...p, nueva: e.target.value }))}
              required
              inputProps={{ minLength: 10 }}
            />
            <Button type="submit" variant="outlined" disabled={pwdBusy || pwd.nueva.length < 10}>
              Guardar
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Snackbar
        open={Boolean(aviso)}
        autoHideDuration={4000}
        onClose={() => setAviso(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={aviso?.tipo ?? 'success'}>{aviso?.txt}</Alert>
      </Snackbar>
    </Stack>
  );
}
