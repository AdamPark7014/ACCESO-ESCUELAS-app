'use client';

/**
 * Tanda 3 — «Cómo se escribió» y defensa oral, dentro de la entrega abierta del maestro (07-12-2026).
 *
 * Nunca hay un porcentaje de «hecho con IA»: se muestran hechos (sesiones, minutos, bloques pegados que siguen en
 * la entrega, la declaración del alumno) y una salida justa, la defensa oral de 2 minutos.
 */
import * as React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HistoryEduIcon from '@mui/icons-material/HistoryEduOutlined';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOverOutlined';

import { useAviso } from '../../../components/ui';
import { autoriaMaestro, type MensajeTutor, type PanelAutoria } from '../../../lib/api-autoria';
import { fechaYHora } from '../../../lib/reloj';

const ESTADO_DEFENSA: Record<string, string> = {
  PROPUESTA: 'Preguntas listas, sin pedir',
  PEDIDA_AUDIO: 'Pedida en audio, esperando respuesta',
  RESPONDIDA: 'Respondida en audio',
  HECHA_EN_CLASE: 'Hecha en clase',
};

/** Texto con los bloques pegados resaltados (rangos ya calculados por el servidor). */
function TextoConPegados({ texto, rangos }: { texto: string; rangos: { inicio: number; fin: number }[] }) {
  const piezas: React.ReactNode[] = [];
  let cursor = 0;
  [...rangos]
    .sort((a, b) => a.inicio - b.inicio)
    .forEach((r, i) => {
      if (r.inicio > cursor) piezas.push(texto.slice(cursor, r.inicio));
      piezas.push(
        <Box
          component="mark"
          key={i}
          title="Entró pegado de una sola vez"
          sx={{ bgcolor: (t) => alpha(t.palette.warning.main, 0.2), color: 'inherit', borderBottom: 2, borderColor: 'warning.main', px: 0.25 }}
        >
          {texto.slice(Math.max(r.inicio, cursor), r.fin)}
        </Box>,
      );
      cursor = Math.max(cursor, r.fin);
    });
  if (cursor < texto.length) piezas.push(texto.slice(cursor));
  return (
    <Typography variant="body2" component="div" sx={{ whiteSpace: 'pre-wrap', maxHeight: 260, overflowY: 'auto' }}>
      {piezas}
    </Typography>
  );
}

function Reproduccion({ tenantId, tareaId, alumnoId }: { tenantId: string; tareaId: string; alumnoId: string }) {
  const [fotos, setFotos] = React.useState<{ en: string; texto: string; pegado: boolean }[] | null>(null);
  const [i, setI] = React.useState(0);
  const aviso = useAviso();
  React.useEffect(() => {
    autoriaMaestro
      .reproduccion(tenantId, tareaId, alumnoId)
      .then((f) => {
        setFotos(f);
        setI(Math.max(0, f.length - 1));
      })
      .catch((e) => {
        setFotos([]);
        aviso.desdeError(e);
      });
  }, [tenantId, tareaId, alumnoId, aviso]);
  if (!fotos) return <Typography variant="body2">Cargando…</Typography>;
  if (fotos.length === 0) return <Typography variant="body2">No hay borradores guardados.</Typography>;
  const f = fotos[i];
  return (
    <Stack spacing={1}>
      <Slider
        value={i}
        min={0}
        max={fotos.length - 1}
        step={1}
        onChange={(_e, v) => setI(v as number)}
        aria-label="Borrador"
        marks={fotos.map((x, n) => (x.pegado ? { value: n } : null)).filter((m): m is { value: number } => !!m)}
      />
      <Typography variant="caption" color="text.secondary">
        Borrador {i + 1} de {fotos.length} · {fechaYHora(f.en)} {f.pegado ? '· aquí entró un bloque pegado' : ''}
      </Typography>
      <Typography
        variant="body2"
        component="div"
        sx={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflowY: 'auto', p: 1, borderRadius: 1, bgcolor: 'action.hover' }}
      >
        {f.texto || <em>(vacío)</em>}
      </Typography>
    </Stack>
  );
}

export function PanelAutoriaMaestro({
  tenantId,
  tareaId,
  alumno,
}: {
  tenantId: string;
  tareaId: string;
  alumno: { id: string; nombre: string };
}) {
  const aviso = useAviso();
  const [panel, setPanel] = React.useState<PanelAutoria | null>(null);
  const [verReproduccion, setVerReproduccion] = React.useState(false);
  const [preguntas, setPreguntas] = React.useState<string[]>([]);
  const [nota, setNota] = React.useState('');
  const [ocupado, setOcupado] = React.useState(false);
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [tutor, setTutor] = React.useState<MensajeTutor[] | null>(null);
  const primer = alumno.nombre.split(/\s+/)[0];

  const cargar = React.useCallback(async () => {
    try {
      const p = await autoriaMaestro.panel(tenantId, tareaId, alumno.id);
      setPanel(p);
      setPreguntas(p.defensa?.preguntas ?? []);
      setNota(p.defensa?.nota ?? '');
    } catch {
      setPanel(null);
    }
  }, [tenantId, tareaId, alumno.id]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);
  React.useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl]);

  if (!panel) return null;
  const r = panel.resumen;
  const correr = async (f: () => Promise<unknown>, ok?: string) => {
    setOcupado(true);
    try {
      await f();
      if (ok) aviso.exito(ok);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Accordion variant="outlined" disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <HistoryEduIcon fontSize="small" />
          <Typography variant="subtitle2">Cómo se escribió</Typography>
          {panel.regla && <Chip size="small" variant="outlined" label={`IA: ${panel.regla.nombre}`} />}
          {panel.escritaEnPlataforma ? (
            <Chip size="small" label={`${r.sesiones} ${r.sesiones === 1 ? 'sesión' : 'sesiones'} · ${r.minutosEscribiendo} min`} />
          ) : (
            <Chip size="small" variant="outlined" label="Sin historial" />
          )}
          {panel.fragmentosPegados.length > 0 && (
            <Chip size="small" color="warning" variant="outlined" label={`${panel.fragmentosPegados.length} bloques pegados`} />
          )}
          {panel.defensa && <Chip size="small" icon={<RecordVoiceOverIcon />} label={ESTADO_DEFENSA[panel.defensa.estado]} />}
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Alert severity="info" variant="outlined">
            {panel.aviso}
          </Alert>

          <Box>
            <Typography variant="subtitle2" gutterBottom>
              Lo que declaró {primer}
            </Typography>
            <Typography variant="body2" color={panel.declaracionIA ? 'text.primary' : 'text.secondary'}>
              {panel.declaracionIA ? `«${panel.declaracionIA}»` : panel.regla ? 'No escribió nada sobre IA.' : 'La tarea no tenía regla de IA.'}
            </Typography>
          </Box>

          {panel.escritaEnPlataforma ? (
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Hechos
              </Typography>
              <Typography variant="body2">
                Escribió en {r.sesiones} {r.sesiones === 1 ? 'sesión' : 'sesiones'}, unos {r.minutosEscribiendo} minutos activos, con{' '}
                {r.borradores} borradores guardados
                {r.primeraEn && r.ultimaEn ? `, del ${fechaYHora(r.primeraEn)} al ${fechaYHora(r.ultimaEn)}` : ''}.{' '}
                {r.bloquesPegados > 0
                  ? `Pegó ${r.bloquesPegados} ${r.bloquesPegados === 1 ? 'bloque largo' : 'bloques largos'} (unas ${r.palabrasPegadas} palabras).`
                  : 'No pegó bloques largos.'}
              </Typography>
              {/* Línea de tiempo: escritura en el color de acento y pegados en ámbar. */}
              {r.linea.length > 0 && r.primeraEn && r.ultimaEn && (
                <Box sx={{ position: 'relative', height: 10, borderRadius: 5, bgcolor: 'action.hover', mt: 1, overflow: 'hidden' }} aria-hidden>
                  {r.linea.map((tramo, n) => {
                    const t0 = new Date(r.primeraEn!).getTime();
                    const total = Math.max(1, new Date(r.ultimaEn!).getTime() - t0);
                    const izq = ((new Date(tramo.desde).getTime() - t0) / total) * 100;
                    const ancho = Math.max(1.2, ((new Date(tramo.hasta).getTime() - new Date(tramo.desde).getTime()) / total) * 100);
                    return (
                      <Box
                        key={n}
                        sx={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: `${izq}%`,
                          width: `${ancho}%`,
                          bgcolor: tramo.tipo === 'pegado' ? 'warning.main' : 'primary.main',
                        }}
                      />
                    );
                  })}
                </Box>
              )}
              <Button size="small" sx={{ mt: 1 }} onClick={() => setVerReproduccion((v) => !v)}>
                {verReproduccion ? 'Ocultar borradores' : 'Ver cómo se escribió'}
              </Button>
              {verReproduccion && <Reproduccion tenantId={tenantId} tareaId={tareaId} alumnoId={alumno.id} />}
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {primer} no escribió en el editor de la plataforma (subió archivo o lo escribió fuera). Eso no es sospechoso por sí mismo.
            </Typography>
          )}

          {panel.entrega?.texto && panel.fragmentosPegados.length > 0 && (
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Entrega con lo pegado resaltado
              </Typography>
              <TextoConPegados texto={panel.entrega.texto} rangos={panel.fragmentosPegados} />
            </Box>
          )}

          {panel.tutor.mensajes > 0 && (
            <Box>
              <Button size="small" onClick={() => void autoriaMaestro.tutor(tenantId, tareaId, alumno.id).then((t) => setTutor(t.mensajes))}>
                Leer su conversación con el tutor ({panel.tutor.mensajes} mensajes)
              </Button>
              {tutor && (
                <Stack spacing={0.75} sx={{ mt: 1, maxHeight: 240, overflowY: 'auto' }}>
                  {tutor.map((m, n) => (
                    <Typography key={n} variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                      <strong>{m.rol === 'alumno' ? primer : 'Tutor'}:</strong> {m.texto}
                    </Typography>
                  ))}
                </Stack>
              )}
            </Box>
          )}

          <Box>
            <Typography variant="subtitle2" gutterBottom>
              Defensa oral de 2 minutos
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Tres preguntas sobre su propio texto: quien lo escribió las contesta sin problema. Hazlas en clase o pídele un audio de 1 minuto.
            </Typography>
            {preguntas.length === 0 ? (
              <Button
                variant="outlined"
                disabled={ocupado || !panel.entrega}
                onClick={() => void correr(() => autoriaMaestro.proponerDefensa(tenantId, tareaId, alumno.id), 'Preguntas listas.')}
              >
                {ocupado ? 'Preparando…' : 'Proponer 3 preguntas'}
              </Button>
            ) : (
              <Stack spacing={1}>
                {preguntas.map((p, n) => (
                  <TextField
                    key={n}
                    size="small"
                    label={`Pregunta ${n + 1}`}
                    value={p}
                    multiline
                    onChange={(e) => setPreguntas((ps) => ps.map((x, k) => (k === n ? e.target.value : x)))}
                  />
                ))}
                {panel.defensa?.origen && (
                  <Typography variant="caption" color="text.secondary">
                    {panel.defensa.origen === 'IA'
                      ? 'Propuestas por la IA a partir de su texto. Edítalas si quieres.'
                      : panel.defensa.origen === 'TEXTO'
                        ? 'Sacadas de frases de su texto (la IA no estaba disponible). Edítalas si quieres.'
                        : 'Escritas o editadas por ti.'}
                  </Typography>
                )}
                {panel.defensa?.estado === 'RESPONDIDA' && panel.defensa.tieneAudio && (
                  <Box>
                    {audioUrl ? (
                      <Box component="audio" controls src={audioUrl} sx={{ width: '100%' }} />
                    ) : (
                      <Button
                        size="small"
                        onClick={() =>
                          void autoriaMaestro
                            .audioDefensa(tenantId, tareaId, alumno.id)
                            .then((b) => setAudioUrl(URL.createObjectURL(b)))
                            .catch((e) => aviso.desdeError(e))
                        }
                      >
                        Escuchar su respuesta ({panel.defensa.respondidaEn ? fechaYHora(panel.defensa.respondidaEn) : ''})
                      </Button>
                    )}
                  </Box>
                )}
                <TextField
                  size="small"
                  label="Tu nota de la defensa (solo la ves tú)"
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  multiline
                  minRows={2}
                />
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Button
                    variant="contained"
                    disabled={ocupado}
                    onClick={() =>
                      void correr(
                        () => autoriaMaestro.editarDefensa(tenantId, tareaId, alumno.id, { preguntas, estado: 'PEDIDA_AUDIO', nota: nota || null }),
                        `Listo: ${primer} verá las preguntas en su tarea y podrá contestar con un audio.`,
                      )
                    }
                  >
                    Pedir respuesta en audio
                  </Button>
                  <Button
                    variant="outlined"
                    disabled={ocupado}
                    onClick={() =>
                      void correr(
                        () => autoriaMaestro.editarDefensa(tenantId, tareaId, alumno.id, { preguntas, estado: 'HECHA_EN_CLASE', nota: nota || null }),
                        'Defensa marcada como hecha en clase.',
                      )
                    }
                  >
                    La hice en clase
                  </Button>
                  <Button
                    disabled={ocupado}
                    onClick={() => void correr(() => autoriaMaestro.editarDefensa(tenantId, tareaId, alumno.id, { preguntas, nota: nota || null }), 'Guardado.')}
                  >
                    Guardar
                  </Button>
                </Stack>
              </Stack>
            )}
          </Box>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
