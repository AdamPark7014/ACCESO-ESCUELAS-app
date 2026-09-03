'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

export default function CobranzaPage() {
  const yo = useUsuario();
  const esTutor = yo?.rol === 'TUTOR';
  const puedeStaff =
    yo?.rol === 'ADMIN' || yo?.rol === 'DIRECTOR' || yo?.rol === 'SUPER_ADMIN';
  const puedePagar =
    esTutor ||
    puedeStaff ||
    yo?.rol === 'OPERADOR';

  const [resumen, setResumen] = React.useState<any>(null);
  const [cargos, setCargos] = React.useState<any[]>([]);
  const [aviso, setAviso] = React.useState<{ txt: string; tipo: 'success' | 'error' } | null>(
    null,
  );
  const [condonarId, setCondonarId] = React.useState<string | null>(null);
  const [motivo, setMotivo] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const cargar = React.useCallback(async () => {
    if (!yo?.tenantId) return;
    try {
      const lista = await api.escuela.cargos(yo.tenantId);
      setCargos(lista);
      if (puedeStaff) {
        setResumen(await api.escuela.cobranza(yo.tenantId));
      } else {
        setResumen(null);
      }
    } catch {
      setCargos([]);
    }
  }, [yo?.tenantId, puedeStaff]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function emitir() {
    if (!yo?.tenantId || !resumen?.cicloVigente?.id) {
      setAviso({ txt: 'No hay ciclo vigente para emitir', tipo: 'error' });
      return;
    }
    setBusy(true);
    try {
      const r = await api.escuela.emitirCargos(yo.tenantId, resumen.cicloVigente.id);
      setAviso({
        txt: `Emitidos ${r.emitidos} cargos ($${(r.montoCentavos / 100).toFixed(2)} ${r.moneda})`,
        tipo: 'success',
      });
      await cargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function pagarDemo(cargoId: string) {
    if (!yo?.tenantId) return;
    setBusy(true);
    try {
      const r = await api.escuela.checkout(yo.tenantId, cargoId, 'DEMO');
      setAviso({ txt: r.mensaje ?? 'Pago DEMO registrado', tipo: 'success' });
      await cargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function confirmarCondonar() {
    if (!yo?.tenantId || !condonarId) return;
    setBusy(true);
    try {
      await api.escuela.condonar(yo.tenantId, condonarId, motivo);
      setAviso({ txt: 'Cargo condonado', tipo: 'success' });
      setCondonarId(null);
      setMotivo('');
      await cargar();
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4">Cobranza</Typography>
      <Typography variant="body2" color="text.secondary">
        $300 MXN / alumno / año. Sin keys de Stripe o Mercado Pago el checkout usa modo DEMO
        (marca el cargo PAGADO sin cobrar). CFDI/IEDU fuera de alcance.
      </Typography>

      {puedeStaff && resumen && (
        <Card variant="outlined">
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Typography variant="h6">Resumen</Typography>
              <Chip size="small" label={`${resumen.total} cargos`} />
              <Chip
                size="small"
                color="warning"
                label={`$${Number(resumen.pesosPendientes).toFixed(2)} pendientes`}
              />
              {resumen.cicloVigente && (
                <Chip size="small" label={`Ciclo ${resumen.cicloVigente.nombre}`} />
              )}
              <Button variant="contained" disabled={busy} onClick={() => void emitir()}>
                Emitir cargos del ciclo
              </Button>
            </Stack>
            <Typography variant="body2" sx={{ mt: 1 }} color="text.secondary">
              Por estado:{' '}
              {Object.entries(resumen.porEstado ?? {})
                .map(([k, v]) => `${k}=${v}`)
                .join(' · ') || 'sin datos'}
            </Typography>
          </CardContent>
        </Card>
      )}

      {esTutor && (
        <Alert severity="info">
          Como tutor solo ves cargos de tus hijos (FAMILIA / PENDIENTE). Puedes pagar en DEMO;
          la condonación es solo para dirección.
        </Alert>
      )}

      {cargos.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography color="text.secondary">
              No hay cargos. El staff puede emitirlos desde el resumen del ciclo vigente.
            </Typography>
          </CardContent>
        </Card>
      )}

      {cargos.map((c) => {
        const nombre = c.alumno?.persona?.nombre ?? c.alumnoId;
        const puedeDemo =
          puedePagar &&
          c.estado === 'PENDIENTE' &&
          (!esTutor || c.quienPaga === 'FAMILIA');
        return (
          <Card key={c.id} variant="outlined">
            <CardContent>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ flexWrap: 'wrap', gap: 1, mb: 1 }}
              >
                <Typography variant="h6">{nombre}</Typography>
                <Chip size="small" label={c.estado} color={c.estado === 'PAGADO' ? 'success' : 'default'} />
                <Chip size="small" variant="outlined" label={`paga ${c.quienPaga}`} />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`$${(c.montoCentavos / 100).toFixed(2)} ${c.moneda}`}
                />
                {c.ciclo?.nombre && <Chip size="small" label={c.ciclo.nombre} />}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                {puedeDemo && (
                  <Button
                    size="small"
                    variant="contained"
                    disabled={busy}
                    onClick={() => void pagarDemo(c.id)}
                  >
                    Pagar DEMO
                  </Button>
                )}
                {puedeStaff && c.estado === 'PENDIENTE' && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="warning"
                    disabled={busy}
                    onClick={() => {
                      setCondonarId(c.id);
                      setMotivo('');
                    }}
                  >
                    Condonar
                  </Button>
                )}
              </Stack>
              {c.motivoCondonacion && (
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                  Motivo: {c.motivoCondonacion}
                </Typography>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Dialog open={Boolean(condonarId)} onClose={() => setCondonarId(null)} fullWidth maxWidth="sm">
        <DialogTitle>Condonar cargo</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Motivo (mín. 8 caracteres)"
            fullWidth
            multiline
            minRows={2}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCondonarId(null)}>Cancelar</Button>
          <Button
            variant="contained"
            color="warning"
            disabled={busy || motivo.trim().length < 8}
            onClick={() => void confirmarCondonar()}
          >
            Condonar
          </Button>
        </DialogActions>
      </Dialog>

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
