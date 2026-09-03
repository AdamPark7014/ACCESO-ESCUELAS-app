'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const ROLES_VISITAS = new Set(['ADMIN', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN']);

function isoOffsetLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const hh = pad(Math.floor(Math.abs(off) / 60));
  const mm = pad(Math.abs(off) % 60);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${hh}:${mm}`
  );
}

export default function Visitas() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? '';
  const puede = yo?.rol ? ROLES_VISITAS.has(yo.rol) : false;

  const [lista, setLista] = React.useState<any[]>([]);
  const [niveles, setNiveles] = React.useState<any[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const [pin, setPin] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const ahora = React.useMemo(() => new Date(), []);
  const luego = React.useMemo(() => {
    const d = new Date();
    d.setHours(d.getHours() + 4);
    return d;
  }, []);

  const [form, setForm] = React.useState({
    nombre: '',
    telefono: '',
    desde: isoOffsetLocal(ahora),
    hasta: isoOffsetLocal(luego),
    accessLevelId: '',
    aperturas: '4',
  });

  const cargar = React.useCallback(async () => {
    if (!tenantId || !puede) return;
    setError(null);
    try {
      const [v, n] = await Promise.all([
        api.visitas.listar(tenantId),
        api.escuela.nivelesAcceso(tenantId).catch(() => []),
      ]);
      setLista(v);
      setNiveles(n);
      setForm((f) =>
        f.accessLevelId || !n[0]?.hctAccessLevelId
          ? f
          : { ...f, accessLevelId: n[0].hctAccessLevelId },
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, [tenantId, puede]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !puede) return;
    if (!form.accessLevelId) {
      setError('Elige un nivel de acceso (espeja en Acceso/Onboarding si la lista está vacía)');
      return;
    }
    setBusy(true);
    setError(null);
    setOk(null);
    setQr(null);
    setPin(null);
    try {
      const out = await api.visitas.crear(tenantId, {
        nombre: form.nombre.trim(),
        telefono: form.telefono.trim() || undefined,
        desde: form.desde,
        hasta: form.hasta,
        accessLevelIds: [form.accessLevelId],
        aperturas: Number(form.aperturas) || 4,
      });
      setOk(`Visita ${out.nombre} · estado ${out.estado}`);
      if (out.qrBase64) setQr(out.qrBase64);
      if (out.respaldoPin) setPin(out.respaldoPin);
      setForm((f) => ({ ...f, nombre: '', telefono: '' }));
      await cargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelar(id: string) {
    if (!tenantId) return;
    setBusy(true);
    try {
      await api.visitas.cancelar(tenantId, id);
      setOk('Visita cancelada');
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!puede) {
    return (
      <Stack spacing={2}>
        <Typography variant="h4">Visitas</Typography>
        <Alert severity="warning">
          Solo ADMIN, OPERADOR o RECEPCIÓN pueden gestionar pases temporales. DIRECTOR/DOCENTE
          no tienen este endpoint a propósito.
        </Alert>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Visitas</Typography>
      <Alert severity="info">
        El QR lo genera HCT y se empuja solo a las puertas del nivel elegido. No se guarda en
        Postgres — solo se muestra una vez. Fechas con offset local (no mandes Z sola).
      </Alert>

      {error && <Alert severity="error">{error}</Alert>}
      {ok && <Alert severity="success">{ok}</Alert>}

      <Card variant="outlined" component="form" onSubmit={crear}>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6">Nuevo pase</Typography>
            <TextField
              required
              label="Nombre visitante"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            />
            <TextField
              label="Teléfono"
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
            />
            <TextField
              required
              label="Desde (ISO con offset)"
              value={form.desde}
              onChange={(e) => setForm({ ...form, desde: e.target.value })}
              helperText="Ej. 2026-09-03T10:00:00-06:00"
            />
            <TextField
              required
              label="Hasta (ISO con offset)"
              value={form.hasta}
              onChange={(e) => setForm({ ...form, hasta: e.target.value })}
            />
            <TextField
              select
              required
              label="Nivel de acceso HCT"
              value={form.accessLevelId}
              onChange={(e) => setForm({ ...form, accessLevelId: e.target.value })}
              helperText={
                niveles.length === 0
                  ? 'Sin niveles locales — espeja en Acceso o usa el seed demo'
                  : undefined
              }
            >
              {niveles.map((n) => (
                <MenuItem key={n.id} value={n.hctAccessLevelId}>
                  {n.nombre} ({n.hctAccessLevelId})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Aperturas"
              type="number"
              value={form.aperturas}
              onChange={(e) => setForm({ ...form, aperturas: e.target.value })}
            />
            <Button type="submit" variant="contained" disabled={busy || !form.nombre.trim()}>
              Crear y pedir QR a HCT
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {(qr || pin) && (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={1}>
              <Typography variant="subtitle1">Credencial en tránsito</Typography>
              {pin && (
                <Typography variant="body2">
                  PIN respaldo: <code>{pin}</code>
                </Typography>
              )}
              {qr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt="QR visita"
                  src={qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}`}
                  style={{ maxWidth: 200, background: '#fff', padding: 8 }}
                />
              )}
              <Button size="small" onClick={() => { setQr(null); setPin(null); }}>
                Ocultar
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Typography variant="h6">Historial local</Typography>
      {lista.length === 0 && (
        <Typography color="text.secondary">Sin visitas registradas.</Typography>
      )}
      {lista.map((v) => (
        <Card key={v.id} variant="outlined">
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="subtitle1">{v.nombre}</Typography>
              <Chip size="small" label={v.estado} />
              <Typography variant="body2" color="text.secondary">
                {new Date(v.desde).toLocaleString('es-MX')} →{' '}
                {new Date(v.hasta).toLocaleString('es-MX')}
              </Typography>
              {v.estado !== 'CANCELADA' && v.estado !== 'CONSUMIDA' && (
                <Button size="small" color="warning" disabled={busy} onClick={() => cancelar(v.id)}>
                  Cancelar
                </Button>
              )}
            </Stack>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
