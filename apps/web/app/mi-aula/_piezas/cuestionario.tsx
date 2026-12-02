'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

import { Cargando, EstadoError, useAviso } from '../../../components/ui';
import {
  miAula,
  type ItemQueSigue,
  type PreguntaParaContestar,
  type RespuestaCuestionario,
} from '../../../lib/api';

type Fase = 'aviso' | 'cargando' | 'contestando' | 'enviando' | 'listo' | 'error';

/**
 * Contestar un cuestionario. El reloj corre desde que se abre (lo cuenta el
 * servidor, no esta pantalla): por eso antes de abrir se avisa cuánto tiempo
 * hay. Al terminar, la calificación llega al momento.
 */
export function DialogoCuestionario({
  tenantId,
  tarea,
  onCerrar,
}: {
  tenantId: string;
  tarea: ItemQueSigue;
  onCerrar: (cambio: boolean) => void;
}) {
  const aviso = useAviso();
  const [fase, setFase] = React.useState<Fase>('aviso');
  const [error, setError] = React.useState<unknown>(null);
  const [intento, setIntento] = React.useState<{ id: string; limiteEn: string | null } | null>(
    null,
  );
  const [preguntas, setPreguntas] = React.useState<PreguntaParaContestar[]>([]);
  const [resp, setResp] = React.useState<Record<string, RespuestaCuestionario>>({});
  const [resultado, setResultado] = React.useState<{
    calificacion: number;
    puntos: number;
    posibles: number;
  } | null>(null);
  const [restan, setRestan] = React.useState<number | null>(null);

  const empezar = async () => {
    setFase('cargando');
    try {
      const r = await miAula.iniciarCuestionario(tenantId, tarea.tareaId);
      setIntento({ id: r.intentoId, limiteEn: r.limiteEn });
      setPreguntas(r.preguntas);
      setFase('contestando');
    } catch (e) {
      setError(e);
      setFase('error');
    }
  };

  const enviar = React.useCallback(async () => {
    if (!intento) return;
    setFase('enviando');
    try {
      const r = await miAula.enviarCuestionario(tenantId, intento.id, resp);
      setResultado(r);
      setFase('listo');
    } catch (e) {
      aviso.desdeError(e);
      setFase('contestando');
    }
  }, [intento, resp, tenantId, aviso]);

  // Reloj visible; al llegar a cero se envía lo que haya (el servidor da 30 s de gracia).
  React.useEffect(() => {
    if (fase !== 'contestando' || !intento?.limiteEn) return;
    const fin = new Date(intento.limiteEn).getTime();
    const tic = () => {
      const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
      setRestan(s);
      if (s === 0) void enviar();
    };
    tic();
    const t = setInterval(tic, 1000);
    return () => clearInterval(t);
  }, [fase, intento, enviar]);

  const contestadas = preguntas.filter((p) => {
    const v = resp[p.id];
    return v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
  }).length;
  const minutos = tarea.cuestionario?.minutos ?? null;

  return (
    <Dialog
      open
      onClose={() =>
        fase === 'contestando' || fase === 'enviando' ? undefined : onCerrar(fase === 'listo')
      }
      maxWidth="md"
      fullWidth
    >
      <DialogTitle>{tarea.titulo}</DialogTitle>
      <DialogContent>
        {fase === 'aviso' && (
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="body2">{tarea.curso}</Typography>
            <Alert severity="info">
              {minutos
                ? `Tienes ${minutos} minutos desde que empieces. Si cierras la ventana, el reloj sigue corriendo.`
                : 'No tiene límite de tiempo, pero se envía una sola vez por intento.'}
            </Alert>
          </Stack>
        )}
        {fase === 'cargando' && <Cargando etiqueta="Preparando tu cuestionario…" alto={160} />}
        {fase === 'error' && <EstadoError error={error} />}
        {(fase === 'contestando' || fase === 'enviando') && (
          <Stack spacing={3} sx={{ pt: 1 }}>
            <Box>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption">
                  {contestadas} de {preguntas.length} contestadas
                </Typography>
                {restan !== null && (
                  <Typography
                    variant="caption"
                    className="ae-cifras"
                    sx={{ fontWeight: 700, color: restan < 60 ? 'var(--ae-peligro)' : undefined }}
                    aria-live="polite"
                  >
                    {Math.floor(restan / 60)}:{String(restan % 60).padStart(2, '0')}
                  </Typography>
                )}
              </Stack>
              <LinearProgress
                variant="determinate"
                value={preguntas.length ? (contestadas / preguntas.length) * 100 : 0}
                sx={{ mt: 0.5, height: 6, borderRadius: 'var(--ae-radio-pill)' }}
                aria-label="Avance del cuestionario"
              />
            </Box>
            {preguntas.map((p, n) => (
              <Box key={p.id} component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
                <Typography component="legend" variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                  {n + 1}. {p.enunciado}{' '}
                  <Box component="span" sx={{ color: 'var(--ae-texto-suave)', fontWeight: 400 }}>
                    ({p.puntos} {p.puntos === 1 ? 'punto' : 'puntos'})
                  </Box>
                </Typography>
                {p.tipo === 'OPCION_MULTIPLE' && !p.variasCorrectas && (
                  <RadioGroup
                    value={(resp[p.id] as string) ?? ''}
                    onChange={(e) => setResp({ ...resp, [p.id]: e.target.value })}
                  >
                    {p.opciones?.map((o) => (
                      <FormControlLabel
                        key={o.id}
                        value={o.id}
                        control={<Radio />}
                        label={o.texto}
                      />
                    ))}
                  </RadioGroup>
                )}
                {p.tipo === 'OPCION_MULTIPLE' && p.variasCorrectas && (
                  <Stack>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      Puede haber más de una correcta.
                    </Typography>
                    {p.opciones?.map((o) => {
                      const sel = (resp[p.id] as string[] | undefined) ?? [];
                      return (
                        <FormControlLabel
                          key={o.id}
                          control={
                            <Checkbox
                              checked={sel.includes(o.id)}
                              onChange={(e) =>
                                setResp({
                                  ...resp,
                                  [p.id]: e.target.checked
                                    ? [...sel, o.id]
                                    : sel.filter((x) => x !== o.id),
                                })
                              }
                            />
                          }
                          label={o.texto}
                        />
                      );
                    })}
                  </Stack>
                )}
                {p.tipo === 'VERDADERO_FALSO' && (
                  <RadioGroup
                    row
                    value={resp[p.id] === undefined ? '' : String(resp[p.id])}
                    onChange={(e) => setResp({ ...resp, [p.id]: e.target.value === 'true' })}
                  >
                    <FormControlLabel value="true" control={<Radio />} label="Verdadero" />
                    <FormControlLabel value="false" control={<Radio />} label="Falso" />
                  </RadioGroup>
                )}
                {(p.tipo === 'RESPUESTA_CORTA' || p.tipo === 'NUMERICA') && (
                  <TextField
                    value={(resp[p.id] as string) ?? ''}
                    onChange={(e) => setResp({ ...resp, [p.id]: e.target.value })}
                    placeholder={p.tipo === 'NUMERICA' ? 'Escribe un número' : 'Tu respuesta'}
                    inputProps={{
                      maxLength: 500,
                      inputMode: p.tipo === 'NUMERICA' ? 'decimal' : 'text',
                      'aria-label': `Respuesta a la pregunta ${n + 1}`,
                    }}
                    sx={{ maxWidth: 420 }}
                  />
                )}
              </Box>
            ))}
          </Stack>
        )}
        {fase === 'listo' && resultado && (
          <Stack spacing={1.5} sx={{ pt: 1 }} alignItems="flex-start">
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Tu calificación
            </Typography>
            <Typography variant="h1" component="p" className="ae-cifras">
              {resultado.calificacion}
            </Typography>
            <Typography variant="body2">
              {resultado.puntos} de {resultado.posibles} puntos. Las respuestas correctas se ven
              cuando el maestro lo permita.
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {fase === 'aviso' && (
          <>
            <Button onClick={() => onCerrar(false)}>Ahora no</Button>
            <Button variant="contained" onClick={() => void empezar()}>
              Empezar
            </Button>
          </>
        )}
        {(fase === 'contestando' || fase === 'enviando') && (
          <Button variant="contained" disabled={fase === 'enviando'} onClick={() => void enviar()}>
            {fase === 'enviando' ? 'Enviando…' : 'Enviar respuestas'}
          </Button>
        )}
        {(fase === 'listo' || fase === 'error') && (
          <Button variant="contained" onClick={() => onCerrar(fase === 'listo')}>
            Cerrar
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
