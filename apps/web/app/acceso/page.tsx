'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api, type Sitio } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

type Veredicto = { permitido: boolean; motivo?: string };

export default function AccesoPage() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? '';
  const puedeGestionar =
    yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';

  const [sitios, setSitios] = React.useState<Sitio[]>([]);
  const [alumnos, setAlumnos] = React.useState<any[]>([]);
  const [niveles, setNiveles] = React.useState<any[]>([]);
  const [veredictos, setVeredictos] = React.useState<Record<string, Veredicto>>({});
  const [photoUrls, setPhotoUrls] = React.useState<Record<string, string>>({});
  const [nivelElegido, setNivelElegido] = React.useState<Record<string, string>>({});
  const [qrVista, setQrVista] = React.useState<{ alumnoId: string; code: string } | null>(
    null,
  );
  const [aviso, setAviso] = React.useState<{ txt: string; tipo: 'success' | 'error' | 'warning' } | null>(
    null,
  );
  const [cargando, setCargando] = React.useState(false);
  const [salud, setSalud] = React.useState<
    Array<{ puertaId: string; nombre: string; estado: string; minutosSinEventos: number | null }>
  >([]);
  const [reenrol, setReenrol] = React.useState<{
    ciclo: { id: string; nombre: string } | null;
    total: number;
    alumnos: Array<{ id: string; nombre: string; nivel: string; credencialAlterna: boolean }>;
  } | null>(null);

  const recargar = React.useCallback(async () => {
    if (!tenantId) return;
    const [s, a, n, re, sp] = await Promise.all([
      api.sitios().catch(() => [] as Sitio[]),
      api.escuela.alumnos(tenantId).catch(() => []),
      api.escuela.nivelesAcceso(tenantId).catch(() => []),
      api.escuela.reenrolamientoPendiente(tenantId).catch(() => null),
      api.saludPuertas().catch(() => []),
    ]);
    setSitios(s);
    setAlumnos(a);
    setNiveles(n);
    setReenrol(re);
    setSalud(sp);

    const vs: Record<string, Veredicto> = {};
    await Promise.all(
      a.map(async (al: any) => {
        try {
          vs[al.id] = await api.escuela.consentimientoFacial(tenantId, al.id);
        } catch {
          vs[al.id] = { permitido: false, motivo: 'sin_veredicto' };
        }
      }),
    );
    setVeredictos(vs);
  }, [tenantId]);

  React.useEffect(() => {
    recargar().catch(() => undefined);
  }, [recargar]);

  async function sincronizarSitios() {
    if (!tenantId) return;
    setCargando(true);
    try {
      await api.sincronizarSitios(tenantId);
      setAviso({ txt: 'Sitios y puertas sincronizados desde HCT', tipo: 'success' });
      await recargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function espejarNiveles() {
    if (!tenantId) return;
    setCargando(true);
    try {
      const out = await api.escuela.espejarNiveles(tenantId);
      setNiveles((out as any).locales ?? []);
      setAviso({
        txt: `Niveles espejados: ${(out as any).upserts ?? 0}`,
        tipo: 'success',
      });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function enrolar(alumno: any) {
    if (!tenantId) return;
    if (alumno.nivel === 'PREESCOLAR' && !alumno.credencialAlterna) {
      setAviso({
        txt: 'Preescolar sin credencial alterna (QR/tarjeta): el facial solo no cubre ~1.15 m. Configura credencialAlterna antes de enrolar.',
        tipo: 'warning',
      });
    }
    const photoUrl = photoUrls[alumno.id]?.trim();
    if (!photoUrl) {
      setAviso({ txt: 'Indica una URL de foto (preferible a Base64)', tipo: 'error' });
      return;
    }
    setCargando(true);
    try {
      await api.escuela.enrolarRostro(tenantId, alumno.id, {
        personInfo: { firstName: alumno.persona?.nombre ?? 'Alumno' },
        photoUrl,
      });
      // No retenemos photoData/photoUrl más allá del submit
      setPhotoUrls((prev) => {
        const next = { ...prev };
        delete next[alumno.id];
        return next;
      });
      setAviso({ txt: `Rostro enviado a HCT para ${alumno.persona?.nombre}`, tipo: 'success' });
      await recargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function pedirQr(alumno: any) {
    if (!tenantId) return;
    setCargando(true);
    try {
      const out = await api.escuela.qrAlumno(tenantId, alumno.id);
      if (!out.code) throw new Error('HCT no devolvió código QR');
      setQrVista({ alumnoId: alumno.id, code: out.code });
      setAviso({
        txt: 'QR obtenido una vez. No se guarda en la base. Puede vencer (~60 s si es dinámico).',
        tipo: 'success',
      });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function asignar(alumnoId: string) {
    if (!tenantId) return;
    const hctAccessLevelId = nivelElegido[alumnoId];
    if (!hctAccessLevelId) {
      setAviso({ txt: 'Elige un nivel de acceso', tipo: 'error' });
      return;
    }
    setCargando(true);
    try {
      await api.escuela.asignarNivel(tenantId, alumnoId, hctAccessLevelId);
      setAviso({ txt: 'Nivel asignado en HCT y espejado localmente', tipo: 'success' });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function setSentido(puertaId: string, sentido: 'ENTRADA' | 'SALIDA') {
    setCargando(true);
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
    } finally {
      setCargando(false);
    }
  }

  async function registrarConsentimientoVentanilla(alumno: any) {
    if (!tenantId || !puedeGestionar) return;
    const tutorId =
      alumno.tutores?.find((r: any) => r.puedeConsentir)?.tutorId ??
      alumno.tutores?.[0]?.tutorId;
    if (!tutorId) {
      setAviso({
        txt: 'Sin tutor vinculado con puedeConsentir. Crea la relación en Familias.',
        tipo: 'error',
      });
      return;
    }
    setCargando(true);
    try {
      await api.escuela.otorgarConsentimiento(tenantId, alumno.id, {
        tutorId,
        proposito: 'FACIAL_BIOMETRICO',
        medio: 'FIRMA_ELECTRONICA',
      });
      setAviso({
        txt: `Consentimiento facial registrado en ventanilla para ${alumno.persona?.nombre ?? alumno.id}`,
        tipo: 'success',
      });
      await recargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  async function quitar(alumnoId: string) {
    if (!tenantId) return;
    const hctAccessLevelId = nivelElegido[alumnoId];
    if (!hctAccessLevelId) {
      setAviso({ txt: 'Elige un nivel de acceso', tipo: 'error' });
      return;
    }
    setCargando(true);
    try {
      await api.escuela.quitarNivel(tenantId, alumnoId, hctAccessLevelId);
      setAviso({ txt: 'Nivel quitado en HCT', tipo: 'success' });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setCargando(false);
    }
  }

  if (!tenantId) {
    return (
      <Alert severity="warning">
        Tu sesión no tiene plantel (tenant). Entra con un usuario de escuela.
      </Alert>
    );
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Acceso y enrolamiento</Typography>
      <Typography variant="body2" color="text.secondary">
        El navegador nunca habla con Hikvision. Las fotos y el QR van a HCT vía nuestra API y
        no se guardan plantillas biométricas ni códigos QR en Postgres.
      </Typography>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Button
          variant="contained"
          disabled={!puedeGestionar || cargando}
          onClick={sincronizarSitios}
        >
          Sincronizar sitios
        </Button>
        <Button
          variant="outlined"
          disabled={!puedeGestionar || cargando}
          onClick={espejarNiveles}
        >
          Espejar niveles HCT
        </Button>
      </Stack>

      {salud.some((p) => p.estado !== 'ACTIVA') && (
        <Alert severity="error">
          <strong>Revisa estos lectores antes de dar la asistencia por buena.</strong> Un
          lector muerto y un día sin faltas se ven igual en el reporte.
          <Typography variant="body2" sx={{ mt: 1 }}>
            {salud
              .filter((p) => p.estado !== 'ACTIVA')
              .map((p) =>
                p.estado === 'SIN_DATOS'
                  ? `${p.nombre}: nunca ha registrado un paso`
                  : `${p.nombre}: sin pasos hace ${p.minutosSinEventos} min mientras el plantel sí registra`,
              )
              .join(' · ')}
          </Typography>
        </Alert>
      )}

      {reenrol && reenrol.total > 0 && (
        <Alert severity="warning">
          <strong>
            {reenrol.total} {reenrol.total === 1 ? 'alumno tiene' : 'alumnos tienen'} el rostro
            enrolado en un ciclo anterior
          </strong>
          {reenrol.ciclo ? ` (ciclo vigente: ${reenrol.ciclo.nombre})` : ''}. Los rostros de
          menores cambian y el reconocimiento se degrada solo. Vuelve a enrolarlos; mientras
          tanto entran con su credencial alterna.
          <Typography variant="body2" sx={{ mt: 1 }}>
            {reenrol.alumnos
              .slice(0, 12)
              .map((a) => `${a.nombre}${a.credencialAlterna ? '' : ' (sin credencial alterna)'}`)
              .join(' · ')}
            {reenrol.total > 12 ? ` y ${reenrol.total - 12} más` : ''}
          </Typography>
        </Alert>
      )}

      <Typography variant="h6">Sitios y puertas</Typography>
      {sitios.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Sin inventario local. Usa «Sincronizar sitios» (requiere ADMIN/DIRECTOR).
            </Typography>
          </CardContent>
        </Card>
      )}
      {sitios.map((s) => (
        <Card key={s.id} variant="outlined">
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle1">{s.nombre}</Typography>
              <Chip size="small" label={`${s.puertas.length} puertas`} />
            </Stack>
            <Stack spacing={1}>
              {s.puertas.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Sin puertas
                </Typography>
              )}
              {s.puertas.map((p) => (
                <Stack
                  key={p.id}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  alignItems={{ sm: 'center' }}
                >
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    {p.nombre}
                  </Typography>
                  <TextField
                    select
                    size="small"
                    label="Sentido"
                    sx={{ minWidth: 160 }}
                    value={p.sentido === 'ENTRADA' || p.sentido === 'SALIDA' ? p.sentido : ''}
                    disabled={!puedeGestionar || cargando}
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

      <Typography variant="h6">Alumnos — consentimiento, rostro y QR</Typography>
      {alumnos.map((a) => {
        const v = veredictos[a.id];
        const qrActivo = qrVista && qrVista.alumnoId === a.id ? qrVista.code : null;
        return (
          <Card key={a.id} variant="outlined">
            <CardContent>
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography variant="h6">{a.persona?.nombre ?? a.id}</Typography>
                  <Chip size="small" label={a.nivel} />
                  {a.credencialAlterna && (
                    <Chip size="small" color="info" label="Credencial alterna" />
                  )}
                  {a.nivel === 'PREESCOLAR' && !a.credencialAlterna && (
                    <Chip size="small" color="warning" label="Preescolar sin QR/tarjeta" />
                  )}
                  <Chip
                    size="small"
                    color={v?.permitido ? 'success' : 'default'}
                    label={
                      v?.permitido
                        ? 'Consentimiento facial OK'
                        : `Facial bloqueado: ${v?.motivo ?? '…'}`
                    }
                  />
                </Stack>

                <TextField
                  size="small"
                  label="URL de foto (photoUrl)"
                  fullWidth
                  value={photoUrls[a.id] ?? ''}
                  onChange={(e) =>
                    setPhotoUrls((prev) => ({ ...prev, [a.id]: e.target.value }))
                  }
                  helperText="Preferimos photoUrl. No pegues Base64 salvo prueba puntual; no se guarda en estado tras enviar."
                  disabled={!puedeGestionar}
                />

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {!v?.permitido && puedeGestionar && (
                    <Button
                      variant="outlined"
                      color="secondary"
                      disabled={cargando}
                      onClick={() => registrarConsentimientoVentanilla(a)}
                    >
                      Registrar consentimiento (ventanilla)
                    </Button>
                  )}
                  <Button
                    variant="contained"
                    disabled={!puedeGestionar || cargando || !v?.permitido}
                    onClick={() => enrolar(a)}
                  >
                    Enrolar rostro
                  </Button>
                  <Button
                    variant="outlined"
                    disabled={!puedeGestionar || cargando}
                    onClick={() => pedirQr(a)}
                  >
                    Obtener QR (una vez)
                  </Button>
                </Stack>

                {qrActivo && (
                  <Box>
                    <Alert severity="info" sx={{ mb: 1 }}>
                      QR en tránsito — ciérralo cuando lo uses. No se persiste.
                    </Alert>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt="QR del alumno"
                      src={
                        qrActivo.startsWith('data:')
                          ? qrActivo
                          : `data:image/png;base64,${qrActivo}`
                      }
                      style={{ maxWidth: 180, background: '#fff', padding: 8 }}
                    />
                    <Button size="small" onClick={() => setQrVista(null)}>
                      Ocultar QR
                    </Button>
                  </Box>
                )}

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="stretch">
                  <TextField
                    select
                    size="small"
                    label="Nivel de acceso"
                    sx={{ minWidth: 220 }}
                    value={nivelElegido[a.id] ?? ''}
                    onChange={(e) =>
                      setNivelElegido((prev) => ({ ...prev, [a.id]: e.target.value }))
                    }
                    disabled={!puedeGestionar || niveles.length === 0}
                  >
                    {niveles.map((n) => (
                      <MenuItem key={n.id} value={n.hctAccessLevelId}>
                        {n.nombre}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Button
                    variant="outlined"
                    disabled={!puedeGestionar || cargando}
                    onClick={() => asignar(a.id)}
                  >
                    Asignar nivel
                  </Button>
                  <Button
                    color="warning"
                    variant="outlined"
                    disabled={!puedeGestionar || cargando}
                    onClick={() => quitar(a.id)}
                  >
                    Quitar nivel
                  </Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        );
      })}

      {alumnos.length === 0 && (
        <Alert severity="info">No hay alumnos en este plantel.</Alert>
      )}

      <Snackbar
        open={Boolean(aviso)}
        autoHideDuration={5000}
        onClose={() => setAviso(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={aviso?.tipo ?? 'success'}>{aviso?.txt}</Alert>
      </Snackbar>
    </Stack>
  );
}
