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
import RefreshIcon from '@mui/icons-material/Refresh';
import SendIcon from '@mui/icons-material/Send';
import Link from 'next/link';
import { avisosEscolares, type ResumenColaAvisos } from '../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { haceCuanto } from '../../lib/formato';

const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE: 'En cola',
  ENVIADO: 'Enviado',
  FALLIDO: 'Fallido',
  DESCARTADO: 'Descartado',
};

const ETIQUETA_CANAL: Record<string, string> = {
  INAPP: 'Portal',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  CORREO: 'Correo',
};

const COLOR_ESTADO: Record<string, 'default' | 'success' | 'warning' | 'error'> = {
  PENDIENTE: 'default',
  ENVIADO: 'success',
  FALLIDO: 'error',
  DESCARTADO: 'warning',
};

/**
 * Dirección: ¿salió el aviso? Conteos por estado/canal y reintento de FALLIDO.
 * Nunca reenvía filas con enviadaEn (el API lo rechaza).
 */
export default function ColaAvisosPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const avisoUi = useAviso();
  const tenantId = yo?.tenantId;

  const [cola, setCola] = React.useState<ResumenColaAvisos | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerColaAvisos) return;
    setError(null);
    try {
      setCola(await avisosEscolares.cola(tenantId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, permisos.puedeVerColaAvisos]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function despachar() {
    if (!tenantId) return;
    setOcupado('despachar');
    try {
      await avisosEscolares.despachar(tenantId);
      avisoUi.exito('Pasada del despachador lanzada');
      await cargar();
    } catch (e) {
      avisoUi.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function reintentar(id: string) {
    if (!tenantId) return;
    setOcupado(id);
    try {
      await avisosEscolares.reintentar(tenantId, id);
      avisoUi.exito('Aviso vuelto a la cola');
      await cargar();
    } catch (e) {
      avisoUi.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  if (!permisos.puedeVerColaAvisos) {
    return (
      <Pagina titulo="Cola de avisos">
        <EstadoVacio
          titulo="Sin acceso"
          descripcion="Solo dirección y administración ven el estado de la cola."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Cola de avisos"
      descripcion="Qué salió, qué falló y por qué. Un FALLIDO se puede volver a intentar; uno ya entregado no."
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button component={Link} href="/inasistencia" variant="text">
            Inasistencia
          </Button>
          <Button component={Link} href="/familia/preferencias" variant="text">
            Canales (familias)
          </Button>
          <Button
            startIcon={<RefreshIcon />}
            onClick={() => void cargar()}
            disabled={ocupado !== null}
          >
            Actualizar
          </Button>
          <Button
            variant="contained"
            startIcon={<SendIcon />}
            onClick={() => void despachar()}
            disabled={ocupado !== null}
          >
            {ocupado === 'despachar' ? 'Despachando…' : 'Despachar ahora'}
          </Button>
        </Stack>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!cola && !error ? <Cargando /> : null}

      {cola ? (
        <Stack spacing={2}>
          <Alert severity="info">
            Los avisos de inasistencia se encolan en{' '}
            <Link href="/inasistencia" style={{ color: 'inherit' }}>
              Inasistencia
            </Link>
            ; las familias eligen canal en{' '}
            <Link href="/familia/preferencias" style={{ color: 'inherit' }}>
              Canales de aviso
            </Link>
            . Un DESCARTADO suele ser baja voluntaria o candado del plantel.
          </Alert>

          {cola.conteos.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Todavía no hay avisos en la cola de este plantel.
            </Typography>
          ) : (
            <Stack spacing={1.25}>
              {(['PENDIENTE', 'ENVIADO', 'FALLIDO', 'DESCARTADO'] as const).map((estado) => {
                const filas = cola.conteos.filter((c) => c.estado === estado);
                if (filas.length === 0) return null;
                const total = filas.reduce((s, c) => s + c.total, 0);
                return (
                  <Card key={estado} variant="outlined">
                    <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                      <Stack direction="row" flexWrap="wrap" alignItems="baseline" gap={1}>
                        <Typography sx={{ fontWeight: 700, minWidth: '8rem' }}>
                          {ETIQUETA_ESTADO[estado] ?? estado}
                        </Typography>
                        <Chip
                          size="small"
                          color={COLOR_ESTADO[estado] ?? 'default'}
                          label={`${total} total`}
                        />
                        {filas.map((c) => (
                          <Chip
                            key={`${c.estado}-${c.canal}`}
                            size="small"
                            variant="outlined"
                            label={`${ETIQUETA_CANAL[c.canal] ?? c.canal}: ${c.total}`}
                          />
                        ))}
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}

          <Typography variant="h6" component="h2">
            Últimos problemas
          </Typography>
          {cola.ultimosProblemas.length === 0 ? (
            <EstadoVacio
              titulo="Sin fallos recientes"
              descripcion="No hay avisos FALLIDO ni DESCARTADO en las últimas filas."
            />
          ) : (
            <Stack spacing={1.25}>
              {cola.ultimosProblemas.map((p) => (
                <Card key={p.id} component="article">
                  <CardContent>
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems={{ sm: 'center' }}
                      spacing={1}
                    >
                      <Stack spacing={0.5} sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700 }}>
                          {p.tipo} · {p.canal} · {p.estado}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {haceCuanto(p.creadoEn)}
                          {p.intentos > 0 ? ` · ${p.intentos} intento(s)` : ''}
                          {p.error ? ` · ${p.error}` : ''}
                        </Typography>
                      </Stack>
                      {p.estado === 'FALLIDO' ? (
                        <Button
                          size="small"
                          disabled={ocupado !== null}
                          onClick={() => void reintentar(p.id)}
                        >
                          {ocupado === p.id ? 'Reintentando…' : 'Reintentar'}
                        </Button>
                      ) : null}
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </Stack>
      ) : null}
    </Pagina>
  );
}
