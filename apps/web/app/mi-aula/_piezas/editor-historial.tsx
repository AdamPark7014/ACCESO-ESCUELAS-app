'use client';

/**
 * Tanda 3 — escribir la respuesta con historial (07-12-2026).
 *
 * - Muestra la regla de IA que puso el maestro, arriba y en palabras.
 * - Guarda una foto del texto cada 20 s mientras se escribe, y en el momento si se pega un bloque largo. Así el
 *   maestro puede ver cómo se escribió; no hay detector ni porcentaje de IA.
 * - Recupera el borrador si el alumno cierra y vuelve.
 * - El alumno declara cómo usó la IA (o que no la usó).
 * - Tutor socrático si la regla lo permite: guía con preguntas, no hace la tarea.
 */
import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Collapse,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PsychologyIcon from '@mui/icons-material/PsychologyOutlined';
import MicIcon from '@mui/icons-material/MicNoneOutlined';
import StopIcon from '@mui/icons-material/StopCircleOutlined';

import { useAviso } from '../../../components/ui';
import { autoriaAlumno, type MensajeTutor, type MiRedaccion } from '../../../lib/api-autoria';

const CADA_MS = 20_000;
const UMBRAL_PEGADO = 40;

export function EditorConHistorial({
  tenantId,
  tareaId,
  valor,
  onCambio,
  deshabilitado,
}: {
  tenantId: string;
  tareaId: string;
  valor: string;
  onCambio: (texto: string) => void;
  deshabilitado?: boolean;
}) {
  const [info, setInfo] = React.useState<MiRedaccion | null>(null);
  const [guardadoEn, setGuardadoEn] = React.useState<string | null>(null);
  const [declaracion, setDeclaracion] = React.useState('');
  const conteo = React.useRef({ tecleados: 0, pegados: 0, ultimo: '', sucio: false });
  /** La familia entregando por su hijo no lleva historial (es del alumno con su cuenta). */
  const sinHistorial = React.useRef(false);
  const valorRef = React.useRef(valor);
  valorRef.current = valor;

  React.useEffect(() => {
    let vivo = true;
    autoriaAlumno
      .redaccion(tenantId, tareaId)
      .then((r) => {
        if (!vivo) return;
        setInfo(r);
        setGuardadoEn(r.guardadoEn);
        setDeclaracion(r.declaracionIA ?? '');
        conteo.current.ultimo = r.texto;
        if (r.texto && !valorRef.current) onCambio(r.texto);
      })
      .catch(() => {
        // Sin historial (sin red o cuenta de tutor): se puede escribir y entregar igual.
        sinHistorial.current = true;
        if (vivo) setInfo({ texto: '', declaracionIA: null, guardadoEn: null, nivelIA: null, regla: null, tutor: false });
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, tareaId]);

  const guardar = React.useCallback(
    async (pegado: string | null = null) => {
      const c = conteo.current;
      if (sinHistorial.current || (!c.sucio && !pegado)) return;
      const foto = { texto: valorRef.current, tecleados: c.tecleados, pegados: c.pegados, pegado };
      c.tecleados = 0;
      c.pegados = 0;
      c.sucio = false;
      c.ultimo = foto.texto;
      try {
        const r = await autoriaAlumno.instantanea(tenantId, tareaId, foto);
        setGuardadoEn(r.guardadoEn);
      } catch {
        // Se reintenta en la siguiente foto: el texto sigue en pantalla.
        c.sucio = true;
      }
    },
    [tenantId, tareaId],
  );

  React.useEffect(() => {
    const t = window.setInterval(() => void guardar(), CADA_MS);
    return () => {
      window.clearInterval(t);
      void guardar();
    };
  }, [guardar]);

  const cambiar = (nuevo: string) => {
    const c = conteo.current;
    const delta = nuevo.length - valorRef.current.length;
    if (delta > 0 && !pegandoRef.current) c.tecleados += delta;
    pegandoRef.current = false;
    c.sucio = true;
    onCambio(nuevo);
  };
  const pegandoRef = React.useRef(false);
  const alPegar = (e: React.ClipboardEvent) => {
    const pegado = e.clipboardData.getData('text');
    pegandoRef.current = true;
    conteo.current.pegados += pegado.length;
    // Un bloque largo se guarda ya, para que la foto marque exactamente qué entró pegado.
    if (pegado.trim().length >= UMBRAL_PEGADO) window.setTimeout(() => void guardar(pegado.slice(0, 4000)), 0);
  };

  const guardarDeclaracion = async () => {
    try {
      await autoriaAlumno.declarar(tenantId, tareaId, declaracion.trim() || null);
    } catch {
      /* se vuelve a intentar al salir del campo otra vez */
    }
  };

  const pideDeclaracion = info?.nivelIA && info.nivelIA !== 'SIN_IA';

  return (
    <Stack spacing={1.5}>
      {info?.regla && (
        <Alert severity={info.nivelIA === 'SIN_IA' ? 'warning' : 'info'} icon={<PsychologyIcon />}>
          <strong>IA en esta tarea: {info.regla.nombre}.</strong> {info.regla.regla}
        </Alert>
      )}
      <TextField
        label="Tu respuesta"
        multiline
        minRows={6}
        value={valor}
        disabled={deshabilitado}
        onChange={(e) => cambiar(e.target.value)}
        onPaste={alPegar}
        onBlur={() => void guardar()}
        inputProps={{ maxLength: 20000 }}
        helperText={
          guardadoEn
            ? `Borrador guardado ${new Date(guardadoEn).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}. Tu maestro puede ver cómo lo escribiste.`
            : 'Se guarda solo mientras escribes. Tu maestro puede ver cómo lo escribiste.'
        }
      />
      {pideDeclaracion && (
        <TextField
          label="¿Usaste IA? Cuenta para qué"
          placeholder="Ej.: le pedí ideas para el esquema y escribí todo yo. O: no la usé."
          value={declaracion}
          onChange={(e) => setDeclaracion(e.target.value)}
          onBlur={() => void guardarDeclaracion()}
          size="small"
          multiline
          minRows={2}
          inputProps={{ maxLength: 600 }}
        />
      )}
      {info?.tutor && <TutorSocratico tenantId={tenantId} tareaId={tareaId} />}
    </Stack>
  );
}

function TutorSocratico({ tenantId, tareaId }: { tenantId: string; tareaId: string }) {
  const aviso = useAviso();
  const [abierto, setAbierto] = React.useState(false);
  const [mensajes, setMensajes] = React.useState<MensajeTutor[] | null>(null);
  const [restantes, setRestantes] = React.useState<number | null>(null);
  const [pregunta, setPregunta] = React.useState('');
  const [pensando, setPensando] = React.useState(false);

  React.useEffect(() => {
    if (!abierto || mensajes) return;
    autoriaAlumno
      .tutor(tenantId, tareaId)
      .then((r) => {
        setMensajes(r.mensajes);
        setRestantes(r.restantes);
      })
      .catch((e) => {
        setMensajes([]);
        aviso.desdeError(e);
      });
  }, [abierto, mensajes, tenantId, tareaId, aviso]);

  const enviar = async () => {
    const p = pregunta.trim();
    if (!p) return;
    setPensando(true);
    try {
      const r = await autoriaAlumno.preguntar(tenantId, tareaId, p);
      setMensajes(r.mensajes);
      setRestantes(r.restantes);
      setPregunta('');
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setPensando(false);
    }
  };

  return (
    <Box>
      <Button size="small" startIcon={<PsychologyIcon />} onClick={() => setAbierto((v) => !v)}>
        {abierto ? 'Ocultar tutor' : '¿Atorado? Pregúntale al tutor'}
      </Button>
      <Collapse in={abierto} unmountOnExit>
        <Paper variant="outlined" sx={{ p: 1.5, mt: 1 }}>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
            El tutor te ayuda a pensar con preguntas; no hace la tarea por ti. Tu maestro puede leer esta conversación.
          </Typography>
          <Stack spacing={1} sx={{ maxHeight: 280, overflowY: 'auto', mb: 1 }} aria-live="polite">
            {(mensajes ?? []).map((m, i) => (
              <Box
                key={i}
                sx={{
                  alignSelf: m.rol === 'alumno' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  px: 1.25,
                  py: 0.75,
                  borderRadius: 2,
                  bgcolor: m.rol === 'alumno' ? 'primary.main' : 'action.hover',
                  color: m.rol === 'alumno' ? 'primary.contrastText' : 'text.primary',
                  whiteSpace: 'pre-wrap',
                }}
              >
                <Typography variant="body2">{m.texto}</Typography>
              </Box>
            ))}
            {mensajes?.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                Cuéntale qué llevas y en qué te atoraste.
              </Typography>
            )}
            {pensando && (
              <Typography variant="body2" color="text.secondary">
                Pensando…
              </Typography>
            )}
          </Stack>
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              fullWidth
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void enviar();
                }
              }}
              placeholder="Escribe tu duda"
              inputProps={{ maxLength: 1200, 'aria-label': 'Pregunta al tutor' }}
              disabled={pensando || restantes === 0}
            />
            <Button variant="contained" onClick={() => void enviar()} disabled={pensando || !pregunta.trim() || restantes === 0}>
              Preguntar
            </Button>
          </Stack>
          {restantes !== null && restantes <= 5 && (
            <Typography variant="caption" color="text.secondary">
              {restantes === 0 ? 'Ya no te quedan preguntas en esta tarea.' : `Te quedan ${restantes} preguntas en esta tarea.`}
            </Typography>
          )}
        </Paper>
      </Collapse>
    </Box>
  );
}

/**
 * Defensa oral de 2 minutos: si el maestro la pidió en audio, el alumno ve las 3 preguntas y graba hasta 60 s.
 * Si no la pidió, no se muestra nada.
 */
export function DefensaOralAlumno({ tenantId, tareaId }: { tenantId: string; tareaId: string }) {
  const aviso = useAviso();
  const [defensa, setDefensa] = React.useState<Awaited<ReturnType<typeof autoriaAlumno.defensa>>>(null);
  const [grabando, setGrabando] = React.useState(false);
  const [segundos, setSegundos] = React.useState(0);
  const [audio, setAudio] = React.useState<Blob | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const grabadora = React.useRef<MediaRecorder | null>(null);
  const reloj = React.useRef<number | null>(null);

  React.useEffect(() => {
    autoriaAlumno.defensa(tenantId, tareaId).then(setDefensa).catch(() => setDefensa(null));
    return () => {
      if (reloj.current) window.clearInterval(reloj.current);
      grabadora.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [tenantId, tareaId]);

  if (!defensa) return null;

  const parar = () => {
    grabadora.current?.stop();
    if (reloj.current) window.clearInterval(reloj.current);
    setGrabando(false);
  };

  const grabar = async () => {
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const g = new MediaRecorder(flujo);
      const trozos: Blob[] = [];
      g.ondataavailable = (e) => e.data.size && trozos.push(e.data);
      g.onstop = () => {
        setAudio(new Blob(trozos, { type: g.mimeType || 'audio/webm' }));
        flujo.getTracks().forEach((t) => t.stop());
      };
      grabadora.current = g;
      g.start();
      setAudio(null);
      setSegundos(0);
      setGrabando(true);
      reloj.current = window.setInterval(() => {
        setSegundos((s) => {
          if (s + 1 >= 60) parar();
          return s + 1;
        });
      }, 1000);
    } catch {
      aviso.error('No pudimos usar el micrófono. Revisa el permiso del navegador o contéstale a tu maestro en clase.');
    }
  };

  const enviar = async () => {
    if (!audio) return;
    setEnviando(true);
    try {
      const r = await autoriaAlumno.responderDefensa(tenantId, tareaId, audio);
      setDefensa({ ...defensa, estado: r.estado, respondidaEn: r.respondidaEn });
      setAudio(null);
      aviso.exito('Listo, tu maestro ya puede escucharte.');
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Typography variant="subtitle2" component="h3">
        Tu maestro te pide explicar tu trabajo (1 minuto)
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, my: 1 }}>
        {defensa.preguntas.map((p, i) => (
          <Typography key={i} component="li" variant="body2" sx={{ mb: 0.5 }}>
            {p}
          </Typography>
        ))}
      </Box>
      {defensa.estado === 'RESPONDIDA' && !audio && (
        <Alert severity="success" sx={{ mb: 1 }}>
          Ya mandaste tu respuesta. Puedes grabar otra si quieres; se queda la última.
        </Alert>
      )}
      <Stack direction="row" spacing={1} alignItems="center">
        {grabando ? (
          <Button variant="contained" color="error" startIcon={<StopIcon />} onClick={parar}>
            Parar ({60 - segundos} s)
          </Button>
        ) : (
          <Button variant="outlined" startIcon={<MicIcon />} onClick={() => void grabar()} disabled={enviando}>
            {audio ? 'Grabar otra vez' : 'Grabar respuesta'}
          </Button>
        )}
        {audio && !grabando && (
          <Button variant="contained" onClick={() => void enviar()} disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar audio'}
          </Button>
        )}
      </Stack>
      {audio && !grabando && <Box component="audio" controls src={URL.createObjectURL(audio)} sx={{ mt: 1, width: '100%' }} />}
    </Paper>
  );
}
