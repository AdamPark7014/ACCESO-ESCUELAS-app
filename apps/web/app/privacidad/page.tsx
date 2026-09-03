'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const TIPOS = [
  { id: 'ACCESO', label: 'Acceso' },
  { id: 'RECTIFICACION', label: 'Rectificación' },
  { id: 'CANCELACION', label: 'Cancelación' },
  { id: 'OPOSICION', label: 'Oposición' },
] as const;

export default function PrivacidadPage() {
  const yo = useUsuario();
  const esTutor = yo?.rol === 'TUTOR';
  const puedeResolver =
    yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';

  const [solicitudes, setSolicitudes] = React.useState<any[]>([]);
  const [hijos, setHijos] = React.useState<any[]>([]);
  const [alumnoId, setAlumnoId] = React.useState('');
  const [tipo, setTipo] = React.useState<(typeof TIPOS)[number]['id']>('ACCESO');
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    const [lista, legal] = await Promise.all([
      api.privacidad.listar(yo.tenantId),
      api.privacidad.aviso(yo.tenantId),
    ]);
    setSolicitudes(lista);
    setAviso(legal.aviso);
    if (esTutor) {
      setHijos(await api.familia.hijos(yo.tenantId));
    } else if (puedeResolver) {
      try {
        setHijos(await api.escuela.alumnos(yo.tenantId));
      } catch {
        setHijos([]);
      }
    }
  }, [yo?.tenantId, esTutor, puedeResolver]);

  React.useEffect(() => {
    cargar().catch((e) => setError((e as Error).message));
  }, [cargar]);

  async function presentar() {
    if (!yo?.tenantId || !alumnoId) return;
    setBusy(true);
    setError(null);
    try {
      await api.privacidad.presentar(yo.tenantId, { alumnoId, tipo });
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function accion(
    fn: () => Promise<unknown>,
  ) {
    if (!yo?.tenantId) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Privacidad · ARCO</Typography>
      <Alert severity="warning">
        {aviso ?? 'No afirma cumplimiento LFPDPPP.'}
      </Alert>
      <Typography variant="body2" color="text.secondary">
        Recibir una solicitud y concederla son actos distintos. El reloj (20 + 15 días
        hábiles, con una prórroga única por un periodo igual) se calcula; no se teclea.
        Los días festivos oficiales no se descuentan, así que el aviso llega antes, nunca
        después. Cancelar borra datos locales y conserva bitácora + constancia
        (conteos/huella). Nunca hay plantillas faciales ni photoData en esta plataforma.
      </Typography>

      {(esTutor || puedeResolver) && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2} direction={{ xs: 'column', sm: 'row' }} alignItems="center">
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>Alumno</InputLabel>
                <Select
                  label="Alumno"
                  value={alumnoId}
                  onChange={(e) => setAlumnoId(e.target.value)}
                >
                  {hijos.map((h) => (
                    <MenuItem key={h.id} value={h.id}>
                      {h.persona?.nombre ?? h.id}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>Tipo</InputLabel>
                <Select
                  label="Tipo"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as typeof tipo)}
                >
                  {TIPOS.map((t) => (
                    <MenuItem key={t.id} value={t.id}>
                      {t.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button
                variant="contained"
                disabled={busy || !alumnoId}
                onClick={() => void presentar()}
              >
                Presentar solicitud
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {error && <Alert severity="error">{error}</Alert>}

      {solicitudes.map((s) => (
        <Card key={s.id} variant="outlined">
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography fontWeight={600}>{s.tipo}</Typography>
              <Chip size="small" label={s.estado} />
              {s.reloj?.enRiesgo && <Chip size="small" color="warning" label="En riesgo" />}
              <Typography variant="body2" color="text.secondary">
                {s.alumno?.persona?.nombre ?? 'Alumno (ya cancelado)'} · recibida{' '}
                {new Date(s.recibidaEn).toLocaleDateString('es-MX')}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ mt: 1 }}>
              Vence respuesta: {s.reloj?.venceRespuesta ?? '—'}
              {s.reloj?.venceEjecucion
                ? ` · Vence ejecución: ${s.reloj.venceEjecucion}`
                : ''}
              {s.prorrogaUsada ? ' · Prórroga usada' : ''}
            </Typography>
            {puedeResolver && (
              <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                {s.estado === 'RECIBIDA' && (
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() =>
                      void accion(() => api.privacidad.tramite(yo!.tenantId!, s.id))
                    }
                  >
                    En trámite
                  </Button>
                )}
                {!s.respondidaEn && !s.prorrogaUsada && (
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() =>
                      void accion(() => api.privacidad.prorroga(yo!.tenantId!, s.id))
                    }
                  >
                    Prorrogar
                  </Button>
                )}
                {!s.respondidaEn && (
                  <>
                    <Button
                      size="small"
                      color="success"
                      disabled={busy}
                      onClick={() =>
                        void accion(() =>
                          api.privacidad.resolver(yo!.tenantId!, s.id, { concedida: true }),
                        )
                      }
                    >
                      Conceder
                    </Button>
                    <Button
                      size="small"
                      color="inherit"
                      disabled={busy}
                      onClick={() =>
                        void accion(() =>
                          api.privacidad.resolver(yo!.tenantId!, s.id, {
                            concedida: false,
                            motivo: 'Negada por responsable de datos',
                          }),
                        )
                      }
                    >
                      Negar
                    </Button>
                  </>
                )}
                {s.estado === 'CONCEDIDA' && (
                  <Button
                    size="small"
                    color="error"
                    disabled={busy}
                    onClick={() =>
                      void accion(() => api.privacidad.ejecutar(yo!.tenantId!, s.id))
                    }
                  >
                    Ejecutar
                  </Button>
                )}
              </Stack>
            )}
            {s.constancia && (
              <Typography variant="caption" display="block" sx={{ mt: 1 }}>
                Constancia: huella {String(s.constancia.huellaSha256).slice(0, 12)}… ·
                inventario {JSON.stringify(s.constancia.inventario)}
              </Typography>
            )}
          </CardContent>
        </Card>
      ))}

      {solicitudes.length === 0 && (
        <Typography color="text.secondary">No hay solicitudes ARCO aún.</Typography>
      )}
    </Stack>
  );
}
