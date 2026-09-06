'use client';

import * as React from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import SendIcon from '@mui/icons-material/Send';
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
        <Stack direction="row" spacing={1}>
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
            Despachar ahora
          </Button>
        </Stack>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!cola && !error ? <Cargando /> : null}

      {cola ? (
        <Stack spacing={2}>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {cola.conteos.length === 0 ? (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                Todavía no hay avisos en la cola de este plantel.
              </Typography>
            ) : (
              cola.conteos.map((c) => (
                <Chip
                  key={`${c.estado}-${c.canal}`}
                  label={`${c.estado} · ${c.canal}: ${c.total}`}
                  variant="outlined"
                />
              ))
            )}
          </Stack>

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
                          Reintentar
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
