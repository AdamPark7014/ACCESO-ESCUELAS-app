'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';

import { Cargando, EstadoError, useAviso } from '../../../components/ui';
import {
  ErrorApi,
  miAula,
  type ItemQueSigue,
  type PreguntaParaContestar,
  type ReglasDelExamen,
  type RespuestaCuestionario,
  type TipoIncidenteExamen,
} from '../../../lib/api';
import { CampoPregunta, estaContestada } from './campo-pregunta';

type Fase =
  | 'aviso'
  | 'cargando'
  | 'contestando'
  | 'enviando'
  | 'listo'
  | 'tiempo'
  | 'error'
  /** Salió del examen Vigilado y el maestro eligió «Pausar». */
  | 'pausado'
  | 'anulado'
  /** El maestro lo puso en nivel Bloqueado: se contesta en la app. */
  | 'solo-app';

const ABIERTO: ReglasDelExamen = {
  nivel: 'ABIERTO',
  alSalir: 'ANOTAR',
  unaPorPantalla: false,
  sinRegresar: false,
  calculadora: false,
};

/** El código que manda la API en un 403 del examen (PAUSADO, ANULADO, SOLO_EN_LA_APP…). */
function codigoDe(e: unknown): string | null {
  if (!(e instanceof ErrorApi) || e.status !== 403) return null;
  const c = e.cuerpo as { error?: unknown } | undefined;
  return typeof c?.error === 'string' ? c.error : null;
}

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
  const [reglas, setReglas] = React.useState<ReglasDelExamen>(ABIERTO);
  /** Una pregunta por pantalla: cuál se ve. */
  const [actual, setActual] = React.useState(0);
  const vigilado = reglas.nivel === 'VIGILADO';

  const empezar = async () => {
    // Pantalla completa se pide aquí, en el toque del alumno: el navegador no
    // deja pedirla después de un await. Si no la da, el examen sigue igual.
    if (tarea.cuestionario && document.fullscreenEnabled && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    setFase('cargando');
    try {
      const r = await miAula.iniciarCuestionario(tenantId, tarea.tareaId);
      const rg = r.examen ?? ABIERTO;
      setReglas(rg);
      if (rg.nivel !== 'VIGILADO' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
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
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      const codigo = codigoDe(e);
      if (codigo === 'PAUSADO') return setFase('pausado');
      if (codigo === 'ANULADO') return setFase('anulado');
      if (codigo === 'SOLO_EN_LA_APP') return setFase('solo-app');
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
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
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
        const codigo = codigoDe(e);
        if (codigo === 'PAUSADO') return setFase('pausado');
        if (codigo === 'ANULADO') return setFase('anulado');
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

  // ── Modo Vigilado: salir de pantalla completa o de la pestaña se reporta, y
  // el servidor dice qué sigue (pausar, anotar, entregar). Pegar se bloquea.
  const reportar = React.useCallback(
    async (tipo: TipoIncidenteExamen, segundos?: number) => {
      if (!intento) return;
      try {
        const { accion } = await miAula.reportarIncidente(tenantId, intento.id, {
          tipo,
          segundos,
          ocurrioEn: new Date().toISOString(),
        });
        if (accion === 'PAUSADO') setFase('pausado');
        else if (accion === 'ANULADO') setFase('anulado');
        else if (accion === 'ENTREGAR') void enviar(true);
      } catch {
        /* sin red: el examen sigue; el servidor no se entera de esta salida */
      }
    },
    [intento, tenantId, enviar],
  );

  React.useEffect(() => {
    if (!vigilado || fase !== 'contestando') return;
    let ocultoDesde: number | null = null;
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'hidden') ocultoDesde = Date.now();
      else if (ocultoDesde !== null) {
        const s = Math.round((Date.now() - ocultoDesde) / 1000);
        ocultoDesde = null;
        void reportar('CAMBIO_PESTANA', s);
      }
    };
    const alCambiarPantalla = () => {
      if (!document.fullscreenElement) void reportar('SALIO_PANTALLA_COMPLETA');
    };
    const alPegar = (e: ClipboardEvent) => {
      e.preventDefault();
      void reportar('PEGAR');
    };
    const sinCopiar = (e: Event) => e.preventDefault();
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    document.addEventListener('fullscreenchange', alCambiarPantalla);
    document.addEventListener('paste', alPegar);
    document.addEventListener('copy', sinCopiar);
    document.addEventListener('contextmenu', sinCopiar);
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad);
      document.removeEventListener('fullscreenchange', alCambiarPantalla);
      document.removeEventListener('paste', alPegar);
      document.removeEventListener('copy', sinCopiar);
      document.removeEventListener('contextmenu', sinCopiar);
    };
  }, [vigilado, fase, reportar]);

  // Si el diálogo se cierra a media pantalla completa, se sale de ella.
  React.useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    },
    [],
  );

  const contestadas = preguntas.filter((p) => estaContestada(p, resp[p.id])).length;
  const unaPorUna = reglas.unaPorPantalla && preguntas.length > 1;
  const visibles = unaPorUna ? preguntas.slice(actual, actual + 1) : preguntas;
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
      fullScreen={vigilado && (fase === 'contestando' || fase === 'enviando')}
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
            {vigilado && (
              <Alert severity="info" icon={false}>
                Examen vigilado: no cambies de pestaña ni salgas de pantalla completa. Si sales, tu maestro lo ve.
              </Alert>
            )}
            {visibles.map((p) => {
              const n = preguntas.indexOf(p);
              return (
                <CampoPregunta
                  key={p.id}
                  p={p}
                  n={n}
                  valor={resp[p.id]}
                  cambiar={(v) => setResp((r) => ({ ...r, [p.id]: v }))}
                />
              );
            })}
            {unaPorUna && (
              <Stack direction="row" spacing={1} alignItems="center">
                {!reglas.sinRegresar && (
                  <Button variant="outlined" disabled={actual === 0} onClick={() => setActual((x) => x - 1)}>
                    Anterior
                  </Button>
                )}
                <Typography variant="caption" className="ae-cifras" sx={{ flex: 1, textAlign: 'center' }}>
                  Pregunta {actual + 1} de {preguntas.length}
                  {reglas.sinRegresar ? ' · no se puede regresar' : ''}
                </Typography>
                <Button
                  variant="outlined"
                  disabled={actual >= preguntas.length - 1}
                  onClick={() => setActual((x) => x + 1)}
                >
                  Siguiente
                </Button>
              </Stack>
            )}
          </Stack>
        )}
        {fase === 'pausado' && (
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="h3" component="p" sx={{ fontSize: 'var(--ae-texto-lg)' }}>
              Tu examen está en pausa
            </Typography>
            <Typography variant="body2">
              Saliste del examen y tu maestro ya lo vio. Pídele que te deje seguir. El reloj no se detuvo.
            </Typography>
          </Stack>
        )}
        {fase === 'anulado' && (
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="h3" component="p" sx={{ fontSize: 'var(--ae-texto-lg)' }}>
              Tu examen quedó anulado
            </Typography>
            <Typography variant="body2">Tu maestro ya lo vio y decide si lo reabre.</Typography>
          </Stack>
        )}
        {fase === 'solo-app' && (
          <Alert severity="info" sx={{ mt: 1 }}>
            Este examen se contesta en la app de QuillSlate, con el teléfono bloqueado. Ábrelo desde la app.
          </Alert>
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
        {fase === 'pausado' && (
          <Button variant="contained" onClick={() => void empezar()}>
            Ya me dejó seguir
          </Button>
        )}
        {(fase === 'anulado' || fase === 'solo-app' || fase === 'pausado') && (
          <Button onClick={() => onCerrar(true)}>Cerrar</Button>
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
