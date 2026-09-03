'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material';
import { api, type Conexion } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const PASOS = [
  'Diagnóstico HCT',
  'Sincronizar sitios',
  'Espejar niveles',
  'Recordatorios a tutores',
];

export default function OnboardingPage() {
  const yo = useUsuario();
  const puede =
    yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';
  const tenantId = yo?.tenantId ?? '';

  const [paso, setPaso] = React.useState(0);
  const [conexion, setConexion] = React.useState<Conexion | null>(null);
  const [errorConexion, setErrorConexion] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [aviso, setAviso] = React.useState<{ tipo: 'success' | 'error' | 'info'; txt: string } | null>(
    null,
  );

  React.useEffect(() => {
    if (!puede) return;
    api
      .conexion()
      .then((c) => {
        setConexion(c);
        setErrorConexion(null);
      })
      .catch((e) => setErrorConexion((e as Error).message));
  }, [puede]);

  async function refrescarConexion() {
    setBusy(true);
    setAviso(null);
    try {
      const c = await api.conexion();
      setConexion(c);
      setErrorConexion(null);
      setAviso({
        tipo: c.configurado ? 'success' : 'info',
        txt: c.configurado
          ? 'Hik-Connect for Teams responde. Equivale a hik:doctor en verde.'
          : 'El servidor aún no tiene sesión HCT configurada.',
      });
    } catch (e) {
      setErrorConexion((e as Error).message);
      setAviso({ tipo: 'error', txt: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function syncSitios() {
    if (!tenantId) return;
    setBusy(true);
    setAviso(null);
    try {
      await api.sincronizarSitios(tenantId);
      setAviso({ tipo: 'success', txt: 'Sitios y puertas espejados desde HCT.' });
    } catch (e) {
      setAviso({ tipo: 'error', txt: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function espejarNiveles() {
    if (!tenantId) return;
    setBusy(true);
    setAviso(null);
    try {
      const r = await api.escuela.espejarNiveles(tenantId);
      const n = (r as { upserts?: number })?.upserts ?? 0;
      setAviso({ tipo: 'success', txt: `Niveles de acceso espejados (${n}).` });
    } catch (e) {
      setAviso({ tipo: 'error', txt: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function sembrarCorreos() {
    if (!tenantId) return;
    setBusy(true);
    setAviso(null);
    try {
      const r = await api.escuela.sembrarRecordatorios(tenantId);
      setAviso({
        tipo: 'success',
        txt: `Se enviaron ${r.enviados} recordatorios a tutores (in-app; sin claves de Hikvision).`,
      });
    } catch (e) {
      setAviso({ tipo: 'error', txt: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (!puede) {
    return (
      <Alert severity="warning">
        El asistente de onboarding es solo para ADMIN o DIRECTOR.
      </Alert>
    );
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Onboarding del plantel</Typography>
      <Typography variant="body2" color="text.secondary">
        Cuatro pasos para dejar el colegio listo. Las credenciales de Hikvision viven solo en el
        servidor; este panel nunca las pide ni las muestra.
      </Typography>

      <Stepper activeStep={paso} alternativeLabel>
        {PASOS.map((p) => (
          <Step key={p}>
            <StepLabel>{p}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {aviso && (
        <Alert severity={aviso.tipo} onClose={() => setAviso(null)}>
          {aviso.txt}
        </Alert>
      )}

      {paso === 0 && (
        <Stack spacing={2}>
          <Typography variant="h6">1. Diagnóstico (hik:doctor)</Typography>
          <Typography variant="body2">
            Consulta el mismo estado que <code>npm run hik:doctor</code>: si hay sesión con la
            nube de Teams. No hay campos de claves aquí.
          </Typography>
          {errorConexion && (
            <Alert severity="error">
              <AlertTitle>Sin respuesta HCT</AlertTitle>
              {errorConexion}
            </Alert>
          )}
          {conexion && !conexion.configurado && (
            <Alert severity="warning">
              <AlertTitle>Sin sesión configurada</AlertTitle>
              Pide a quien opera el servidor que complete la integración HCT. Este asistente no
              acepta secretos.
            </Alert>
          )}
          {conexion?.configurado && (
            <Alert severity="success">
              <AlertTitle>Conectado</AlertTitle>
              <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', gap: 1 }}>
                {conexion.areaDomain && <Chip size="small" label={conexion.areaDomain} />}
                {conexion.userId && (
                  <Chip size="small" variant="outlined" label={`usuario ${conexion.userId}`} />
                )}
              </Stack>
            </Alert>
          )}
          <Box>
            <Button variant="contained" disabled={busy} onClick={refrescarConexion}>
              Volver a probar
            </Button>
          </Box>
        </Stack>
      )}

      {paso === 1 && (
        <Stack spacing={2}>
          <Typography variant="h6">2. Sincronizar sitios</Typography>
          <Typography variant="body2">
            Trae áreas y puertas de HCT al inventario local. No sustituye un mapa físico del
            plantel; solo espeja IDs.
          </Typography>
          <Box>
            <Button variant="contained" disabled={busy || !tenantId} onClick={syncSitios}>
              Sincronizar sitios
            </Button>
          </Box>
        </Stack>
      )}

      {paso === 2 && (
        <Stack spacing={2}>
          <Typography variant="h6">3. Espejar niveles de acceso</Typography>
          <Typography variant="body2">
            Copia los niveles HCT a la base local para asignarlos a alumnos después.
          </Typography>
          <Box>
            <Button variant="contained" disabled={busy || !tenantId} onClick={espejarNiveles}>
              Espejar niveles
            </Button>
          </Box>
        </Stack>
      )}

      {paso === 3 && (
        <Stack spacing={2}>
          <Typography variant="h6">4. Recordatorios a tutores</Typography>
          <Typography variant="body2">
            Siembra avisos in-app para que cada tutor revise consentimiento y portal familia. No
            envía secretos de Hikvision.
          </Typography>
          <Box>
            <Button variant="contained" disabled={busy || !tenantId} onClick={sembrarCorreos}>
              Sembrar recordatorios
            </Button>
          </Box>
        </Stack>
      )}

      <Stack direction="row" spacing={1}>
        <Button disabled={paso === 0 || busy} onClick={() => setPaso((p) => p - 1)}>
          Atrás
        </Button>
        <Button
          disabled={paso >= PASOS.length - 1 || busy}
          variant="outlined"
          onClick={() => setPaso((p) => p + 1)}
        >
          Siguiente
        </Button>
      </Stack>
    </Stack>
  );
}
