'use client';

/**
 * ALERTAS DE PUERTA — lo que levantaron las reglas del plantel (ADR-0011).
 *
 * Vive en la caseta porque ahí está quien puede mirar: el vigilante ve la
 * alerta, voltea a la puerta y la atiende con una nota. También se monta en
 * «Reglas de acceso», con el historial completo.
 *
 * Una alerta nunca detuvo a nadie: el paso ya ocurrió y la salida quedó libre
 * (ADR-0010). Por eso los textos dicen «mira», no «detén».
 */
import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckCircleOutline';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActiveOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import {
  alertasDePuerta,
  esProhibido,
  type AlertaDePuerta,
  type SeveridadAlerta,
} from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';
import { EstadoError, EstadoVacio, FilasEsqueleto, useAviso } from '../../../components/ui';

const COLOR: Record<SeveridadAlerta, { borde: string; fondo: string; texto: string; etiqueta: string }> = {
  URGENTE: {
    borde: 'var(--ae-peligro)',
    fondo: 'var(--ae-peligro-fondo)',
    texto: 'var(--ae-peligro)',
    etiqueta: 'Urgente',
  },
  ATENCION: {
    borde: 'var(--ae-aviso)',
    fondo: 'var(--ae-aviso-fondo)',
    texto: 'var(--ae-texto)',
    etiqueta: 'Atención',
  },
  INFO: { borde: 'var(--ae-info)', fondo: 'var(--ae-info-fondo)', texto: 'var(--ae-texto)', etiqueta: 'Informativa' },
};

/** «hace 3 min», «08:42». Reloj del navegador solo para lo relativo. */
function cuando(iso: string, ahora: number): string {
  const t = new Date(iso).getTime();
  const min = Math.round((ahora - t) / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  return new Date(iso).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Mexico_City',
  });
}

export interface PropsPanelAlertas {
  /** 'caseta' = compacto, solo abiertas y con sondeo; 'historial' = con filtro de estado. */
  modo?: 'caseta' | 'historial';
  /** Cada cuánto se refresca en modo caseta. */
  sondeoMs?: number;
  /** Se llama con el número de abiertas cada vez que se recarga. */
  onCuenta?: (abiertas: number) => void;
}

export function PanelAlertas({ modo = 'caseta', sondeoMs = 20_000, onCuenta }: PropsPanelAlertas) {
  const usuario = useUsuario();
  const tenantId = usuario?.tenantId ?? null;
  const aviso = useAviso();
  const [estado, setEstado] = React.useState<'ABIERTA' | 'TODAS'>('ABIERTA');
  const [datos, setDatos] = React.useState<{ alertas: AlertaDePuerta[]; total: number } | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ahora, setAhora] = React.useState(() => Date.now());
  const [atendiendo, setAtendiendo] = React.useState<AlertaDePuerta | null>(null);

  const filtro = modo === 'caseta' ? 'ABIERTA' : estado;

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      const r = await alertasDePuerta.listar(tenantId, { estado: filtro, limite: modo === 'caseta' ? 20 : 100 });
      setDatos(r);
      setError(null);
      setAhora(Date.now());
      if (filtro === 'ABIERTA') onCuenta?.(r.total);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, filtro, modo, onCuenta]);

  React.useEffect(() => {
    void cargar();
    if (modo !== 'caseta') return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void cargar();
    }, sondeoMs);
    return () => window.clearInterval(id);
  }, [cargar, modo, sondeoMs]);

  // Sin permiso (RECEPCIÓN sin la capacidad, DOCENTE): el panel no existe.
  if (error && esProhibido(error)) return null;

  // En la caseta, lo normal es «sin alertas» (una línea): mientras llega se reserva esa línea, invisible, y no el esqueleto
  // de una tarjeta de 200 px que luego se encogía y empujaba la lista de pases (CLS).
  if (modo === 'caseta' && !datos && !error) {
    return (
      <Stack direction="row" spacing={1} alignItems="center" aria-hidden sx={{ visibility: 'hidden', fontSize: 'var(--ae-texto-sm)', px: 0.5 }}>
        <CheckIcon fontSize="small" />
        <span>Sin alertas de puerta abiertas.</span>
      </Stack>
    );
  }

  const abiertas = datos?.alertas.filter((a) => a.estado === 'ABIERTA') ?? [];
  const urgentes = abiertas.filter((a) => a.severidad === 'URGENTE').length;

  if (modo === 'caseta' && datos && datos.total === 0) {
    // En la caseta, cero alertas no merece una tarjeta entera: una línea basta.
    return (
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)', px: 0.5 }}
        role="status"
      >
        <CheckIcon fontSize="small" sx={{ color: 'var(--ae-exito)' }} />
        <span>Sin alertas de puerta abiertas.</span>
      </Stack>
    );
  }

  return (
    <Box
      component="section"
      aria-labelledby="titulo-alertas-puerta"
      sx={{
        border: '1px solid',
        borderColor: urgentes > 0 ? 'var(--ae-peligro)' : 'var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        overflow: 'hidden',
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        alignItems={{ sm: 'center' }}
        justifyContent="space-between"
        sx={{
          px: 2,
          py: 1.5,
          bgcolor: urgentes > 0 ? 'var(--ae-peligro-fondo)' : 'var(--ae-superficie-hundida)',
          borderBottom: '1px solid var(--ae-borde)',
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <NotificationsActiveIcon sx={{ color: urgentes > 0 ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }} />
          <Typography id="titulo-alertas-puerta" variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
            Alertas de puerta
          </Typography>
          {datos && filtro === 'ABIERTA' && (
            <Chip
              size="small"
              label={`${datos.total} ${datos.total === 1 ? 'abierta' : 'abiertas'}`}
              sx={{
                fontWeight: 700,
                bgcolor: urgentes > 0 ? 'var(--ae-peligro)' : 'var(--ae-superficie)',
                color: urgentes > 0 ? 'var(--ae-texto-invertido)' : 'var(--ae-texto)',
              }}
            />
          )}
        </Stack>
        {modo === 'historial' && (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={estado}
            onChange={(_, v) => v && setEstado(v)}
            aria-label="Qué alertas ver"
          >
            <ToggleButton value="ABIERTA">Abiertas</ToggleButton>
            <ToggleButton value="TODAS">Todas</ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>

      <Box sx={{ p: 1.5 }}>
        {error ? (
          <EstadoError error={error} onReintentar={cargar} compacto />
        ) : !datos ? (
          <FilasEsqueleto n={2} alto={64} />
        ) : datos.alertas.length === 0 ? (
          <EstadoVacio
            enTarjeta={false}
            icono={<CheckIcon />}
            titulo={filtro === 'ABIERTA' ? 'Nada que atender' : 'Todavía no hay alertas'}
            descripcion="Las alertas aparecen cuando un paso coincide con una regla de vigilancia del plantel."
          />
        ) : (
          <Stack spacing={1} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {datos.alertas.map((a) => (
              <FilaAlerta key={a.id} alerta={a} ahora={ahora} onAtender={() => setAtendiendo(a)} />
            ))}
            {datos.total > datos.alertas.length && (
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', px: 0.5 }}>
                Se muestran {datos.alertas.length} de {datos.total}.
              </Typography>
            )}
          </Stack>
        )}
      </Box>

      <DialogoAtender
        alerta={atendiendo}
        onCerrar={() => setAtendiendo(null)}
        onHecho={async (estadoNuevo, nota) => {
          if (!tenantId || !atendiendo) return;
          try {
            await alertasDePuerta.atender(tenantId, atendiendo.id, estadoNuevo, nota);
            aviso.exito(estadoNuevo === 'ATENDIDA' ? 'Alerta atendida.' : 'Alerta descartada.');
            setAtendiendo(null);
            await cargar();
          } catch (e) {
            aviso.desdeError(e);
            await cargar();
          }
        }}
      />
    </Box>
  );
}

function FilaAlerta({
  alerta: a,
  ahora,
  onAtender,
}: {
  alerta: AlertaDePuerta;
  ahora: number;
  onAtender: () => void;
}) {
  const c = COLOR[a.severidad];
  const abierta = a.estado === 'ABIERTA';
  return (
    <Box
      component="li"
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: '1fr auto' },
        gap: 1.5,
        alignItems: 'center',
        p: 1.5,
        borderRadius: 'var(--ae-radio-md)',
        borderLeft: `4px solid ${abierta ? c.borde : 'var(--ae-borde-fuerte)'}`,
        bgcolor: abierta ? c.fondo : 'var(--ae-superficie-hundida)',
        opacity: abierta ? 1 : 0.85,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Typography component="span" sx={{ fontWeight: 700, fontSize: 'var(--ae-texto-base)' }}>
            {a.personaNombre ?? 'Persona sin identificar'}
          </Typography>
          <Chip
            size="small"
            label={c.etiqueta}
            variant={abierta ? 'filled' : 'outlined'}
            sx={{
              height: 20,
              fontSize: 'var(--ae-texto-2xs)',
              fontWeight: 700,
              letterSpacing: 'var(--ae-tracking-ancho)',
              textTransform: 'uppercase',
              bgcolor: abierta && a.severidad === 'URGENTE' ? 'var(--ae-peligro)' : undefined,
              color: abierta && a.severidad === 'URGENTE' ? 'var(--ae-texto-invertido)' : undefined,
            }}
          />
          <Typography component="span" variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            <time dateTime={a.ocurrioEn}>{cuando(a.ocurrioEn, ahora)}</time>
          </Typography>
        </Stack>
        <Typography variant="body2" sx={{ mt: 0.25 }}>
          {a.mensaje}
        </Typography>
        <Stack
          direction="row"
          spacing={2}
          sx={{ mt: 0.5, color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-xs)' }}
          flexWrap="wrap"
          useFlexGap
        >
          {a.puertaNombre && (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <DoorIcon sx={{ fontSize: 14 }} />
              <span>{a.puertaNombre}</span>
            </Stack>
          )}
          <Stack direction="row" spacing={0.5} alignItems="center">
            <RuleIcon sx={{ fontSize: 14 }} />
            <span>{a.reglaNombre}</span>
          </Stack>
          {!abierta && (
            <span>
              {a.estado === 'ATENDIDA' ? 'Atendida' : 'Descartada'}
              {a.atendidaPorNombre ? ` por ${a.atendidaPorNombre}` : ''}
              {a.nota ? ` · «${a.nota}»` : ''}
            </span>
          )}
        </Stack>
      </Box>
      {abierta && (
        <Tooltip title="Registra qué hiciste. La alerta queda en el historial.">
          <Button variant="contained" size="small" onClick={onAtender} sx={{ justifySelf: { sm: 'end' } }}>
            Atender
          </Button>
        </Tooltip>
      )}
    </Box>
  );
}

function DialogoAtender({
  alerta,
  onCerrar,
  onHecho,
}: {
  alerta: AlertaDePuerta | null;
  onCerrar: () => void;
  onHecho: (estado: 'ATENDIDA' | 'DESCARTADA', nota?: string) => Promise<void>;
}) {
  const [nota, setNota] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  React.useEffect(() => {
    if (alerta) setNota('');
  }, [alerta]);

  const hacer = async (estado: 'ATENDIDA' | 'DESCARTADA') => {
    setEnviando(true);
    try {
      await onHecho(estado, nota.trim() || undefined);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={!!alerta} onClose={enviando ? undefined : onCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Atender alerta</DialogTitle>
      <DialogContent>
        {alerta && (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Alert severity={alerta.severidad === 'URGENTE' ? 'error' : alerta.severidad === 'ATENCION' ? 'warning' : 'info'}>
              <strong>{alerta.personaNombre ?? 'Persona sin identificar'}</strong> — {alerta.mensaje}
            </Alert>
            <TextField
              label="¿Qué pasó? (opcional)"
              placeholder="Ej. La recogió su mamá; dirección ya tenía el aviso."
              value={nota}
              onChange={(e) => setNota(e.target.value.slice(0, 300))}
              multiline
              minRows={2}
              autoFocus
              helperText={`${nota.length}/300 · Queda en el historial con tu nombre y la hora.`}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
        <Button onClick={() => hacer('DESCARTADA')} disabled={enviando} color="inherit">
          Descartar
        </Button>
        <Button onClick={() => hacer('ATENDIDA')} disabled={enviando} variant="contained">
          Marcar atendida
        </Button>
      </DialogActions>
    </Dialog>
  );
}
