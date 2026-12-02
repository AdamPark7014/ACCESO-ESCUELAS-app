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
  ErrorApi,
  miAula,
  type ItemQueSigue,
  type PreguntaParaContestar,
  type RespuestaCuestionario,
} from '../../../lib/api';

type Fase = 'aviso' | 'cargando' | 'contestando' | 'enviando' | 'listo' | 'tiempo' | 'error';

const borradorDe = (id: string) => `ae-cuestionario-${id}`;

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
  /** Lo que se le anuncia al lector de pantalla: a los 5 min y al último minuto, no cada segundo. */
  const [anuncio, setAnuncio] = React.useState('');
  const [confirmarVacias, setConfirmarVacias] = React.useState(false);
  /** El envío automático se intenta UNA vez: si falla, no se reintenta cada segundo. */
  const autoEnviado = React.useRef(false);

  const empezar = async () => {
    setFase('cargando');
    try {
      const r = await miAula.iniciarCuestionario(tenantId, tarea.tareaId);
      setIntento({ id: r.intentoId, limiteEn: r.limiteEn });
      setPreguntas(r.preguntas);
      // Si recargó la página a medio cuestionario, el servidor le devuelve el
      // mismo intento: se recupera lo que llevaba contestado.
      try {
        const guardado = localStorage.getItem(borradorDe(r.intentoId));
        if (guardado) setResp(JSON.parse(guardado) as Record<string, RespuestaCuestionario>);
      } catch {
        /* sin almacenamiento: se empieza en blanco */
      }
      setFase('contestando');
    } catch (e) {
      setError(e);
      setFase('error');
    }
  };

  React.useEffect(() => {
    if (!intento || fase !== 'contestando') return;
    try {
      localStorage.setItem(borradorDe(intento.id), JSON.stringify(resp));
    } catch {
      /* lleno o bloqueado: no pasa nada */
    }
  }, [resp, intento, fase]);

  const terminar = React.useCallback(
    (r: { calificacion: number; puntos: number; posibles: number }) => {
      setResultado(r);
      setFase('listo');
      if (intento) {
        try {
          localStorage.removeItem(borradorDe(intento.id));
        } catch {
          /* nada */
        }
      }
    },
    [intento],
  );

  const enviar = React.useCallback(
    async (automatico: boolean) => {
      if (!intento) return;
      setFase('enviando');
      setConfirmarVacias(false);
      try {
        terminar(await miAula.enviarCuestionario(tenantId, intento.id, resp));
      } catch (e) {
        // 409 = ya estaba enviado (otra pestaña, o el servidor lo cerró solo):
        // no es un error, se muestra cómo quedó.
        if (e instanceof ErrorApi && e.status === 409) {
          try {
            terminar(await miAula.resultadoCuestionario(tenantId, intento.id));
            return;
          } catch {
            /* cae al aviso de abajo */
          }
        }
        // Sin tiempo, un reintento fallido vuelve al aviso (con su botón), no
        // a un formulario con el reloj en cero.
        if (automatico || (restan !== null && restan <= 0)) {
          if (!automatico) aviso.desdeError(e);
          setFase('tiempo');
        } else {
          aviso.desdeError(e);
          setFase('contestando');
        }
      }
    },
    [intento, resp, tenantId, aviso, terminar, restan],
  );

  // Reloj visible; al llegar a cero se envía lo que haya, una sola vez (el
  // servidor da 30 s de gracia y, si no llega, lo cierra él con lo guardado).
  React.useEffect(() => {
    if (fase !== 'contestando' || !intento?.limiteEn) return;
    const fin = new Date(intento.limiteEn).getTime();
    const tic = () => {
      const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
      setRestan(s);
      if (s === 300) setAnuncio('Quedan 5 minutos.');
      if (s === 60) setAnuncio('Queda 1 minuto.');
      if (s === 0 && !autoEnviado.current) {
        autoEnviado.current = true;
        void enviar(true);
      }
    };
    tic();
    const t = setInterval(tic, 1000);
    // Con la pestaña de fondo el navegador frena los intervalos: al volver se
    // revisa al momento.
    document.addEventListener('visibilitychange', tic);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tic);
    };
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
        fase === 'contestando' || fase === 'enviando' || fase === 'cargando'
          ? undefined
          : onCerrar(fase === 'listo' || fase === 'tiempo')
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
                : 'No tiene límite de minutos, pero si la tarea cierra antes de que envíes, se manda solo lo que lleves. Se envía una vez por intento.'}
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
                    role="timer"
                    aria-label={`Tiempo restante: ${Math.floor(restan / 60)} minutos ${restan % 60} segundos`}
                  >
                    {Math.floor(restan / 60)}:{String(restan % 60).padStart(2, '0')}
                  </Typography>
                )}
              </Stack>
              <Box
                aria-live="assertive"
                sx={{
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clip: 'rect(0 0 0 0)',
                }}
              >
                {anuncio}
              </Box>
              <LinearProgress
                variant="determinate"
                value={preguntas.length ? (contestadas / preguntas.length) * 100 : 0}
                sx={{ mt: 0.5, height: 6, borderRadius: 'var(--ae-radio-pill)' }}
                aria-label="Avance del cuestionario"
              />
            </Box>
            {preguntas.map((p, n) => (
              <Box key={p.id} component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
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
        {fase === 'tiempo' && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            Se acabó el tiempo y tus respuestas no se pudieron enviar (revisa tu conexión). Toca
            «Reintentar el envío» ahora: hay unos segundos de gracia. Si no entra, avísale a tu
            maestro.
          </Alert>
        )}
        {confirmarVacias && fase === 'contestando' && contestadas < preguntas.length && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            Te faltan {preguntas.length - contestadas}{' '}
            {preguntas.length - contestadas === 1 ? 'pregunta' : 'preguntas'} por contestar. Las
            vacías cuentan como incorrectas.
          </Alert>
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
          <Button
            variant="contained"
            disabled={fase === 'enviando'}
            onClick={() => {
              if (contestadas < preguntas.length && !confirmarVacias) setConfirmarVacias(true);
              else void enviar(false);
            }}
          >
            {fase === 'enviando'
              ? 'Enviando…'
              : confirmarVacias && contestadas < preguntas.length
                ? 'Enviar de todos modos'
                : 'Enviar respuestas'}
          </Button>
        )}
        {fase === 'tiempo' && (
          <Button onClick={() => void enviar(false)}>Reintentar el envío</Button>
        )}
        {(fase === 'listo' || fase === 'error' || fase === 'tiempo') && (
          <Button variant="contained" onClick={() => onCerrar(fase !== 'error')}>
            Cerrar
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
