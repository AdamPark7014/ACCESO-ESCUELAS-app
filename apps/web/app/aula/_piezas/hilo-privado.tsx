'use client';

import * as React from 'react';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/LockOutlined';
import SendIcon from '@mui/icons-material/Send';

import { Cargando, EstadoError, useAviso } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { clase, type MensajePrivado } from '../../../lib/api';
import { fechaMedia, hora } from '../../../lib/reloj';

/**
 * La conversación privada de una tarea entre el maestro y un alumno (y su
 * familia). No la ve el resto del grupo: es el «comentario privado» de
 * Classroom. El maestro y la familia pasan `alumnoId`; el alumno, no.
 */
export function HiloPrivado({ tenantId, tareaId, alumnoId, conQuien }: { tenantId: string; tareaId: string; alumnoId?: string; conQuien: string }) {
  const usuario = useUsuario();
  const aviso = useAviso();
  const [mensajes, setMensajes] = React.useState<MensajePrivado[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [texto, setTexto] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [intento, setIntento] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    setError(null);
    setMensajes(null);
    clase.privados(tenantId, tareaId, alumnoId).then(
      (m) => vivo && setMensajes(m),
      (e) => vivo && setError(e),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, tareaId, alumnoId, intento]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setEnviando(true);
    try {
      setMensajes(await clase.escribirPrivado(tenantId, tareaId, t, alumnoId));
      setTexto('');
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} alignItems="center">
        <LockIcon fontSize="small" sx={{ color: 'var(--ae-texto-tenue)' }} aria-hidden />
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          Solo lo ven {conQuien}. El resto del grupo no.
        </Typography>
      </Stack>
      {error ? (
        <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} compacto />
      ) : mensajes === null ? (
        <Cargando etiqueta="Cargando mensajes…" alto={60} />
      ) : mensajes.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          Todavía no hay mensajes privados.
        </Typography>
      ) : (
        <Stack spacing={1}>
          {mensajes.map((m) => {
            const mio = m.autor?.id === usuario?.id;
            return (
              <Box
                key={m.id}
                sx={{
                  alignSelf: mio ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  px: 1.5,
                  py: 1,
                  borderRadius: 'var(--ae-radio-md)',
                  bgcolor: mio ? 'var(--ae-superficie-hundida)' : 'var(--ae-superficie)',
                  border: '1px solid var(--ae-borde)',
                }}
              >
                <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                  {m.cuerpo}
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {mio ? 'Tú' : (m.autor?.nombre ?? 'Alguien')} · {fechaMedia(m.creadoEn)} a las {hora(m.creadoEn)}
                </Typography>
              </Box>
            );
          })}
        </Stack>
      )}
      <Box component="form" onSubmit={(e) => void enviar(e)}>
        <Stack spacing={1} alignItems="flex-end">
          <TextField size="small" label="Mensaje privado" multiline minRows={2} fullWidth value={texto} onChange={(e) => setTexto(e.target.value)} inputProps={{ maxLength: 1000 }} />
          <Button type="submit" variant="outlined" startIcon={<SendIcon />} disabled={enviando || !texto.trim()}>
            {enviando ? 'Enviando…' : 'Enviar'}
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
