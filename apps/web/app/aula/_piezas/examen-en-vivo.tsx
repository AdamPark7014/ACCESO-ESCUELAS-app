'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';

import { Cargando, EstadoError, useAviso, useConfirmar } from '../../../components/ui';
import { constructorCuestionario, type IntentoEnVivo } from '../../../lib/api';

/**
 * Tablero en vivo del examen (fase 1): una tarjeta por alumno con su estado
 * y lo que pasó. Se refresca cada 5 segundos. La pausa y el anulado van en
 * tinta llena, no en rojo ni ámbar: esos colores son del semáforo de acceso.
 */

const INCIDENTE: Record<string, string> = {
  SALIO_PANTALLA_COMPLETA: 'salió de pantalla completa',
  CAMBIO_PESTANA: 'cambió de pestaña o de app',
  PERDIO_FOCO: 'perdió el foco',
  PEGAR: 'intentó pegar texto',
  CAPTURA: 'tomó una captura',
  SALIO_FIJADO: 'salió del fijado de pantalla',
  ABRIO_APP_PROHIBIDA: 'abrió una app prohibida',
  SIN_CONEXION: 'se quedó sin conexión',
  REINICIO: 'reinició el equipo',
  CODIGO_DOCENTE: 'lo dejaste continuar',
};
const ESTADO: Record<IntentoEnVivo['estado'], string> = {
  CONTESTANDO: 'Contestando',
  PAUSADO: 'En pausa',
  ANULADO: 'Anulado',
  ENTREGO: 'Entregó',
};
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' });

export function DialogoEnVivo({
  tenantId,
  tarea,
  onCerrar,
}: {
  tenantId: string;
  tarea: { id: string; titulo: string };
  onCerrar: () => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [lista, setLista] = React.useState<IntentoEnVivo[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    try {
      setLista(await constructorCuestionario.enVivo(tenantId, tarea.id));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tarea.id]);

  React.useEffect(() => {
    void cargar();
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void cargar();
    }, 5000);
    return () => window.clearInterval(t);
  }, [cargar]);

  async function continuar(i: IntentoEnVivo) {
    setOcupado(i.intentoId);
    try {
      await constructorCuestionario.dejarContinuar(tenantId, i.intentoId);
      aviso.exito(`${i.alumno.nombre} puede seguir. Quedó anotado.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function anular(i: IntentoEnVivo) {
    const r = await confirmar({
      titulo: `¿Anular el examen de ${i.alumno.nombre}?`,
      descripcion: 'No podrá seguir contestando hasta que lo dejes continuar.',
      textoConfirmar: 'Anular',
      destructivo: true,
    });
    if (!r.confirmado) return;
    setOcupado(i.intentoId);
    try {
      await constructorCuestionario.anular(tenantId, i.intentoId);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  const cuenta = (e: IntentoEnVivo['estado']) => (lista ?? []).filter((i) => i.estado === e).length;
  // Primero lo que pide atención: anulados y en pausa.
  const orden: IntentoEnVivo['estado'][] = ['ANULADO', 'PAUSADO', 'CONTESTANDO', 'ENTREGO'];
  const ordenada = [...(lista ?? [])].sort(
    (a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || a.alumno.nombre.localeCompare(b.alumno.nombre),
  );

  return (
    <Dialog open onClose={onCerrar} fullScreen={telefono} maxWidth="lg" fullWidth aria-labelledby="titulo-en-vivo">
      <DialogTitle id="titulo-en-vivo" sx={{ pb: 0.5 }}>
        En vivo
        <Typography variant="body2" component="span" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
          {tarea.titulo} · se actualiza cada 5 segundos
        </Typography>
      </DialogTitle>
      <DialogContent>
        {error != null && lista === null && <EstadoError error={error} onReintentar={() => void cargar()} />}
        {lista === null && error == null && <Cargando etiqueta="Buscando quién está contestando…" alto={200} />}
        {lista !== null && (
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {orden.map((e) => (
                <Chip key={e} label={`${cuenta(e)} ${ESTADO[e].toLowerCase()}`} variant="outlined" className="ae-cifras" />
              ))}
            </Stack>
            {lista.length === 0 ? (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Nadie lo ha abierto todavía.
              </Typography>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', lg: 'repeat(4, 1fr)' },
                  gap: 1.25,
                }}
              >
                {ordenada.map((i) => {
                  const alerta = i.estado === 'PAUSADO' || i.estado === 'ANULADO';
                  const salidas = i.incidentes.filter((x) => x.tipo !== 'CODIGO_DOCENTE');
                  return (
                    <Paper
                      key={i.intentoId}
                      variant="outlined"
                      sx={{ p: 1.5, borderWidth: alerta ? 2 : 1, borderColor: alerta ? 'text.primary' : undefined }}
                    >
                      <Stack spacing={0.75}>
                        <Chip
                          size="small"
                          label={i.estado === 'ANULADO' && i.motivoAnulado ? `Anulado · ${i.motivoAnulado}` : ESTADO[i.estado]}
                          sx={{
                            alignSelf: 'flex-start',
                            fontWeight: 700,
                            ...(alerta ? { bgcolor: 'text.primary', color: 'background.paper' } : {}),
                          }}
                        />
                        <Typography variant="body2" fontWeight={600}>
                          {i.alumno.nombre}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Empezó {hora(i.iniciadoEn)}
                          {i.enviadoEn ? ` · entregó ${hora(i.enviadoEn)}` : ''}
                          {salidas.length > 0 ? ` · ${salidas.length} ${salidas.length === 1 ? 'incidente' : 'incidentes'}` : ''}
                        </Typography>
                        {i.incidentes.length > 0 && (
                          <Box component="ul" sx={{ m: 0, pl: 2, typography: 'caption', color: 'var(--ae-texto-suave)' }}>
                            {i.incidentes.slice(-4).map((x, n) => (
                              <li key={n}>
                                {hora(x.ocurrioEn)} {INCIDENTE[x.tipo] ?? x.tipo}
                                {x.segundos ? ` · ${x.segundos} s` : ''}
                              </li>
                            ))}
                          </Box>
                        )}
                        {alerta && (
                          <Button
                            size="small"
                            variant="contained"
                            disabled={ocupado === i.intentoId}
                            onClick={() => void continuar(i)}
                          >
                            Dejar continuar
                          </Button>
                        )}
                        {i.estado === 'CONTESTANDO' && (
                          <Button size="small" disabled={ocupado === i.intentoId} onClick={() => void anular(i)}>
                            Anular
                          </Button>
                        )}
                      </Stack>
                    </Paper>
                  );
                })}
              </Box>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
