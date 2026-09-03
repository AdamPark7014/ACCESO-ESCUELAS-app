'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const PROPOSITOS = [
  { id: 'FACIAL_BIOMETRICO', label: 'Rostro / biométricos' },
  { id: 'COMUNICACIONES', label: 'Comunicaciones' },
  { id: 'LMS', label: 'Aula digital' },
] as const;

export default function FamiliaPage() {
  const yo = useUsuario();
  const [hijos, setHijos] = React.useState<any[]>([]);
  const [consentimientos, setConsentimientos] = React.useState<any[]>([]);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    const [h, c] = await Promise.all([
      api.familia.hijos(yo.tenantId),
      api.familia.consentimientos(yo.tenantId),
    ]);
    setHijos(h);
    setConsentimientos(c);
  }, [yo?.tenantId]);

  React.useEffect(() => {
    cargar().catch((e) => setError((e as Error).message));
  }, [cargar]);

  async function consentir(alumnoId: string, proposito: string) {
    if (!yo?.tenantId) return;
    setBusy(`${alumnoId}:${proposito}`);
    setError(null);
    setAviso(null);
    try {
      await api.familia.otorgarConsentimiento(yo.tenantId, {
        alumnoId,
        proposito,
        medio: 'PORTAL_TUTOR',
      });
      setAviso(`Consentimiento ${proposito} registrado. No se guardó ninguna foto.`);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function revocar(consentimientoId: string, label: string) {
    if (!yo?.tenantId) return;
    setBusy(`rev:${consentimientoId}`);
    setError(null);
    setAviso(null);
    try {
      await api.familia.revocarConsentimiento(yo.tenantId, consentimientoId);
      setAviso(`Revocado: ${label}. El enrolamiento facial queda bloqueado si era biométrico.`);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function otorgadoDe(alumnoId: string, proposito: string) {
    return consentimientos.find(
      (c) => c.alumnoId === alumnoId && c.proposito === proposito && c.estado === 'OTORGADO',
    );
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h4">Mi familia</Typography>
        <Button component={Link} href="/familia/avisos" variant="outlined">
          Avisos
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">
        Aquí autorizas el tratamiento de datos de tus hijos. El rostro vive en Hik-Connect
        for Teams; esta plataforma no almacena plantillas ni photoData. Puedes revocar en
        cualquier momento.
      </Typography>
      {aviso && <Alert severity="success">{aviso}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {hijos.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              Aún no hay alumnos vinculados a tu expediente de tutor.
            </Typography>
          </CardContent>
        </Card>
      )}
      {hijos.map((h) => (
        <Card key={h.id} variant="outlined">
          <CardContent>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h6">{h.persona?.nombre ?? h.id}</Typography>
                <Chip size="small" label={h.nivel} />
                <Chip size="small" variant="outlined" label={h.grupo?.nombre ?? 'sin grupo'} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                Consentimientos (portal del tutor)
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                {PROPOSITOS.map((p) => {
                  const ot = otorgadoDe(h.id, p.id);
                  if (ot) {
                    return (
                      <Stack key={p.id} direction="row" spacing={0.5} alignItems="center">
                        <Chip size="small" color="success" label={`✓ ${p.label}`} />
                        <Button
                          size="small"
                          color="warning"
                          disabled={busy === `rev:${ot.id}`}
                          onClick={() => revocar(ot.id, p.label)}
                        >
                          Revocar
                        </Button>
                      </Stack>
                    );
                  }
                  return (
                    <Button
                      key={p.id}
                      size="small"
                      variant="contained"
                      disabled={busy === `${h.id}:${p.id}`}
                      onClick={() => consentir(h.id, p.id)}
                    >
                      Autorizar {p.label}
                    </Button>
                  );
                })}
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
