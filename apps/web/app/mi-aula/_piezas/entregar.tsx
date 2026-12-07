'use client';

import * as React from 'react';
import { HiloPrivado } from '../../aula/_piezas/hilo-privado';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Divider,
  Typography,
} from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFileOutlined';
import CloseIcon from '@mui/icons-material/Close';

import { useAviso } from '../../../components/ui';
import { ErrorApi, miAula, type ItemQueSigue } from '../../../lib/api';
import { DefensaOralAlumno, EditorConHistorial } from './editor-historial';

const MAX_ARCHIVOS = 5;
const MAX_MB = 25;
const ACEPTA =
  '.pdf,.jpg,.jpeg,.png,.webp,.heic,.gif,.mp3,.m4a,.ogg,.wav,.mp4,.mov,.webm,.docx,.xlsx,.pptx';

/**
 * Entregar una tarea: archivos (hasta 5 de 25 MB) y/o texto, según lo que
 * pidió el maestro. El servidor revisa el tipo real del archivo, el antivirus,
 * los intentos y el cierre; aquí solo se ayuda a no mandar algo que va a rebotar.
 */
export function DialogoEntregar({
  tenantId,
  tarea,
  onCerrar,
}: {
  tenantId: string;
  tarea: ItemQueSigue;
  onCerrar: (cambio: boolean) => void;
}) {
  const aviso = useAviso();
  const [archivos, setArchivos] = React.useState<File[]>([]);
  const [texto, setTexto] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [recibo, setRecibo] = React.useState<{ recibo: string; tarde: boolean } | null>(null);
  /** El servidor la rechazó (cerró, sin intentos, ya no existe): al cerrar se recarga la lista. */
  const [rechazada, setRechazada] = React.useState(false);
  const entrada = React.useRef<HTMLInputElement>(null);

  const pideArchivo = tarea.tipoEntrega === 'ARCHIVO' || tarea.tipoEntrega === 'AMBOS';
  const pideTexto = tarea.tipoEntrega === 'TEXTO' || tarea.tipoEntrega === 'AMBOS';
  const grandes = archivos.filter((a) => a.size > MAX_MB * 1024 * 1024);
  const listo =
    !enviando &&
    grandes.length === 0 &&
    (tarea.tipoEntrega === 'ARCHIVO'
      ? archivos.length > 0
      : tarea.tipoEntrega === 'TEXTO'
        ? texto.trim().length > 0
        : archivos.length > 0 || texto.trim().length > 0);

  const enviar = async () => {
    setEnviando(true);
    try {
      const r = await miAula.entregar(tenantId, tarea.tareaId, archivos, texto.trim() || undefined);
      setRecibo({ recibo: r.recibo, tarde: r.tarde });
    } catch (e) {
      aviso.desdeError(e);
      if (e instanceof ErrorApi && [403, 404, 409].includes(e.status)) setRechazada(true);
    } finally {
      setEnviando(false);
    }
  };
  // A medio envío no se cierra: cerrar sin recibo dejaba la tarea en la lista
  // y el alumno la volvía a mandar (intento duplicado).
  const cerrar = (cambio: boolean) => {
    if (!enviando) onCerrar(cambio || rechazada);
  };

  return (
    <Dialog open onClose={() => cerrar(Boolean(recibo))} maxWidth="sm" fullWidth>
      <DialogTitle>{tarea.titulo}</DialogTitle>
      <DialogContent>
        {recibo ? (
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Alert severity="success">
              Entregada{recibo.tarde ? ' (tarde)' : ''}. Tu maestro ya la puede ver.
            </Alert>
            <Typography variant="body2">
              Recibo:{' '}
              <Box
                component="span"
                className="ae-cifras"
                sx={{ fontWeight: 700, letterSpacing: '0.04em' }}
              >
                {recibo.recibo}
              </Box>
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              Guárdalo: es la prueba de qué mandaste y a qué hora.
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ pt: 1 }}>
            {tarea.devuelta && tarea.observacion && (
              <Alert severity="info">
                Tu maestro te pidió corregir: «{tarea.observacion}»
              </Alert>
            )}
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {tarea.curso}
              {tarea.restantes !== null
                ? tarea.restantes === 0
                  ? ' · es tu último intento'
                  : ` · después de este te ${tarea.restantes === 1 ? 'queda 1 intento' : `quedan ${tarea.restantes} intentos`}`
                : ''}
            </Typography>
            {pideTexto && (
              // Tanda 3: con historial de redacción, regla de IA visible, declaración y tutor.
              <EditorConHistorial
                tenantId={tenantId}
                tareaId={tarea.tareaId}
                valor={texto}
                onCambio={setTexto}
                deshabilitado={enviando}
              />
            )}
            {pideArchivo && (
              <Box>
                <input
                  ref={entrada}
                  type="file"
                  multiple
                  accept={ACEPTA}
                  hidden
                  onChange={(e) => {
                    const nuevos = Array.from(e.target.files ?? []);
                    const todos = [...archivos, ...nuevos];
                    if (todos.length > MAX_ARCHIVOS) {
                      aviso.error(
                        `Solo caben ${MAX_ARCHIVOS} archivos; se quedaron fuera ${todos.length - MAX_ARCHIVOS}.`,
                      );
                    }
                    setArchivos(todos.slice(0, MAX_ARCHIVOS));
                    e.target.value = '';
                  }}
                />
                <Button
                  variant="outlined"
                  startIcon={<AttachFileIcon />}
                  onClick={() => entrada.current?.click()}
                  disabled={archivos.length >= MAX_ARCHIVOS}
                >
                  Adjuntar archivo
                </Button>
                <Typography
                  variant="caption"
                  component="p"
                  sx={{ mt: 0.75, color: 'var(--ae-texto-suave)' }}
                >
                  PDF, foto, audio, video u Office. Hasta {MAX_ARCHIVOS} archivos de {MAX_MB} MB.
                </Typography>
                {archivos.length > 0 && (
                  <Stack spacing={0.5} sx={{ mt: 1 }}>
                    {archivos.map((a, i) => (
                      <Stack key={`${a.name}-${i}`} direction="row" alignItems="center" spacing={1}>
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{
                            flex: 1,
                            minWidth: 0,
                            color: a.size > MAX_MB * 1024 * 1024 ? 'var(--ae-peligro)' : undefined,
                          }}
                          title={a.name}
                        >
                          {a.name} · {(a.size / 1024 / 1024).toFixed(1)} MB
                        </Typography>
                        <IconButton
                          size="small"
                          aria-label={`Quitar ${a.name}`}
                          onClick={() => setArchivos((xs) => xs.filter((_x, j) => j !== i))}
                        >
                          <CloseIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    ))}
                  </Stack>
                )}
                {grandes.length > 0 && (
                  <Alert severity="error" sx={{ mt: 1 }}>
                    Algún archivo pasa de {MAX_MB} MB. Quítalo o comprímelo.
                  </Alert>
                )}
              </Box>
            )}
            {tarea.grupo === 'VENCIDA' && (
              <Alert severity="warning">Ya venció: se entrega como tarde.</Alert>
            )}
          </Stack>
        )}
        <Box sx={{ mt: 2 }}>
          <DefensaOralAlumno tenantId={tenantId} tareaId={tarea.tareaId} />
        </Box>
        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
          ¿Dudas? Pregúntale al maestro
        </Typography>
        <HiloPrivado tenantId={tenantId} tareaId={tarea.tareaId} conQuien="tú, tu maestro y tu familia" />
      </DialogContent>
      <DialogActions>
        {recibo ? (
          <Button variant="contained" onClick={() => cerrar(true)}>
            Listo
          </Button>
        ) : (
          <>
            <Button disabled={enviando} onClick={() => cerrar(false)}>
              Cancelar
            </Button>
            <Button variant="contained" disabled={!listo} onClick={() => void enviar()}>
              {enviando ? 'Enviando…' : 'Entregar'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
