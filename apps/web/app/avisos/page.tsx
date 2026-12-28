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
  IrAlInicio,
  Pagina,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { haceCuanto } from '../../lib/formato';

const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE: 'Por enviar',
  ENVIADO: 'Enviados',
  FALLIDO: 'No se pudieron enviar',
  DESCARTADO: 'No se enviaron',
};

/** Lo mismo, para un aviso suelto. */
const ESTADO_DE_UNO: Record<string, string> = {
  FALLIDO: 'no se pudo enviar',
  DESCARTADO: 'no se envió',
};

const ETIQUETA_TIPO: Record<string, string> = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida',
  INASISTENCIA: 'No llegó a la escuela',
  COBRO: 'Pago',
  CONSENTIMIENTO: 'Autorización',
  COMUNICADO: 'Comunicado',
};

const ETIQUETA_CANAL: Record<string, string> = {
  INAPP: 'App y portal',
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
      avisoUi.exito('Listo, se están enviando los avisos pendientes.');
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
      avisoUi.exito('Listo, el aviso se vuelve a enviar.');
      await cargar();
    } catch (e) {
      avisoUi.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  if (!permisos.puedeVerColaAvisos) return <IrAlInicio />;

  return (
    <Pagina
      titulo="Avisos a las familias"
      descripcion="Qué avisos salieron, cuáles no y por qué. Los que no se pudieron enviar se pueden volver a intentar."
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button component={Link} href="/inasistencia" variant="text">
            Inasistencia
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
            {ocupado === 'despachar' ? 'Enviando…' : 'Enviar pendientes'}
          </Button>
        </Stack>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!cola && !error ? <Cargando /> : null}

      {cola ? (
        <Stack spacing={2}>
          <Alert severity="info">
            Los avisos de «no llegó a la escuela» se mandan desde{' '}
            <Link href="/inasistencia" style={{ color: 'inherit' }}>
              Inasistencia
            </Link>
            . Si uno aparece como «no se envió», lo más común es que la familia haya apagado ese aviso o que la
            escuela lo tenga retenido.
          </Alert>

          {cola.conteos.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Todavía no hay avisos.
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
                          label={`${total} en total`}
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
            Los últimos que no salieron
          </Typography>
          {cola.ultimosProblemas.length === 0 ? (
            <EstadoVacio
              titulo="Todo salió bien"
              descripcion="Ningún aviso reciente se quedó sin enviar."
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
                          {ETIQUETA_TIPO[p.tipo] ?? 'Aviso'} · {ETIQUETA_CANAL[p.canal] ?? p.canal} · {ESTADO_DE_UNO[p.estado] ?? p.estado}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {haceCuanto(p.creadoEn)}
                          {p.intentos > 0 ? ` · ${p.intentos} ${p.intentos === 1 ? 'intento' : 'intentos'}` : ''}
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
