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
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';

import { useAviso } from '../../../components/ui';
import { ErrorApi, reglasDeTarea, type ReglasDeTarea } from '../../../lib/api';
import { autoriaMaestro, NIVELES_IA, type NivelIA } from '../../../lib/api-autoria';

/** ISO → valor de `<input type="datetime-local">` en la hora del aparato. */
function aLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const aIso = (v: string) => (v ? new Date(v).toISOString() : null);

/**
 * Las reglas de una tarea: cuándo abre, vence y cierra; cuántos intentos;
 * qué intento cuenta; cómo se entrega; y si las notas salen en borrador.
 * Antes no había pantalla para nada de esto: existía en la API y solo se podía
 * cambiar a mano.
 */
export function DialogoReglasTarea({
  tenantId,
  tarea,
  onCerrar,
}: {
  tenantId: string;
  tarea: ReglasDeTarea & { id: string; titulo: string; nivelIA?: NivelIA | null };
  onCerrar: (cambio: boolean) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const [abreEn, setAbreEn] = React.useState(aLocal(tarea.abreEn));
  const [venceEn, setVenceEn] = React.useState(aLocal(tarea.venceEn));
  const [cierraEn, setCierraEn] = React.useState(aLocal(tarea.cierraEn));
  const [intentos, setIntentos] = React.useState(tarea.intentosMax === null ? 'sin' : String(tarea.intentosMax ?? 1));
  const [aceptaTarde, setAceptaTarde] = React.useState(tarea.aceptaTarde ?? true);
  const [cuenta, setCuenta] = React.useState(tarea.cuentaIntento ?? 'ULTIMO');
  const [tipo, setTipo] = React.useState(tarea.tipoEntrega ?? 'AMBOS');
  const [puntos, setPuntos] = React.useState(tarea.puntos == null ? '' : String(tarea.puntos));
  const [borrador, setBorrador] = React.useState(tarea.notasEnBorrador ?? false);
  // Tanda 3: qué IA se permite. «sin-regla» = no se ha dicho (no se muestra nada al alumno).
  const [nivelIA, setNivelIA] = React.useState<string>(tarea.nivelIA ?? 'sin-regla');
  const [guardando, setGuardando] = React.useState(false);
  const [publicando, setPublicando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await reglasDeTarea.fijar(tenantId, tarea.id, {
        abreEn: aIso(abreEn),
        venceEn: aIso(venceEn),
        cierraEn: aIso(cierraEn),
        intentosMax: intentos === 'sin' ? null : Number(intentos),
        aceptaTarde,
        cuentaIntento: cuenta,
        tipoEntrega: tipo,
        puntos: puntos.trim() === '' ? null : Number(puntos),
        notasEnBorrador: borrador,
      });
      const nuevoNivel = nivelIA === 'sin-regla' ? null : (nivelIA as NivelIA);
      if (nuevoNivel !== (tarea.nivelIA ?? null)) await autoriaMaestro.fijarNivel(tenantId, tarea.id, nuevoNivel);
      aviso.exito('Reglas de la tarea guardadas.');
      onCerrar(true);
    } catch (e) {
      if (e instanceof ErrorApi && (e.status === 400 || e.status === 409)) setError(e.message);
      else aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function publicar() {
    setPublicando(true);
    try {
      const r = await reglasDeTarea.publicarNotas(tenantId, tarea.id);
      aviso.exito(r.publicadas ? `Se publicaron ${r.publicadas} ${r.publicadas === 1 ? 'nota' : 'notas'}.` : 'No había notas pendientes de publicar.');
      onCerrar(true);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setPublicando(false);
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : () => onCerrar(false)} fullWidth maxWidth="sm" fullScreen={telefono}>
      <DialogTitle>Reglas de «{tarea.titulo}»</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField label="Abre" type="datetime-local" value={abreEn} onChange={(e) => setAbreEn(e.target.value)} InputLabelProps={{ shrink: true }} helperText="Antes, el alumno y la familia no la ven." sx={{ flex: 1 }} />
            <TextField label="Vence" type="datetime-local" value={venceEn} onChange={(e) => setVenceEn(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField label="Cierra" type="datetime-local" value={cierraEn} onChange={(e) => setCierraEn(e.target.value)} InputLabelProps={{ shrink: true }} helperText="Después ya no se recibe nada." sx={{ flex: 1 }} />
            <FormControlLabel control={<Switch checked={aceptaTarde} onChange={(e) => setAceptaTarde(e.target.checked)} />} label="Acepta entregas tarde" sx={{ flex: 1, minHeight: 44 }} />
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField select label="Intentos" value={intentos} onChange={(e) => setIntentos(e.target.value)} sx={{ flex: 1 }}>
              {['1', '2', '3', '5', '10'].map((n) => (
                <MenuItem key={n} value={n}>
                  {n === '1' ? 'Uno' : n}
                </MenuItem>
              ))}
              <MenuItem value="sin">Sin límite</MenuItem>
            </TextField>
            <TextField select label="Cuenta" value={cuenta} onChange={(e) => setCuenta(e.target.value)} sx={{ flex: 1 }}>
              <MenuItem value="ULTIMO">El último intento</MenuItem>
              <MenuItem value="MEJOR">El mejor</MenuItem>
              <MenuItem value="PROMEDIO">El promedio</MenuItem>
            </TextField>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField select label="Cómo se entrega" value={tipo} onChange={(e) => setTipo(e.target.value)} sx={{ flex: 1 }}>
              <MenuItem value="AMBOS">Archivo o texto</MenuItem>
              <MenuItem value="ARCHIVO">Solo archivo</MenuItem>
              <MenuItem value="TEXTO">Solo texto</MenuItem>
              <MenuItem value="PAPEL">En papel (lo registra el maestro)</MenuItem>
            </TextField>
            <TextField label="Puntos" type="number" inputMode="numeric" value={puntos} onChange={(e) => setPuntos(e.target.value)} helperText="Vacío = sin puntos." sx={{ flex: 1 }} />
          </Stack>
          <TextField
            select
            label="Inteligencia artificial"
            value={nivelIA}
            onChange={(e) => setNivelIA(e.target.value)}
            helperText={
              nivelIA === 'sin-regla'
                ? 'Sin regla escrita. Decirla evita malentendidos: el alumno la ve arriba de su respuesta.'
                : `${NIVELES_IA.find((n) => n.valor === nivelIA)?.regla ?? ''} El alumno la ve arriba de su respuesta; con Ideas, Edición o Libre tiene un tutor que guía sin hacer la tarea.`
            }
          >
            <MenuItem value="sin-regla">Sin regla escrita</MenuItem>
            {NIVELES_IA.map((n) => (
              <MenuItem key={n.valor} value={n.valor}>
                {n.nombre}
              </MenuItem>
            ))}
          </TextField>
          <Box>
            <FormControlLabel
              control={<Switch checked={borrador} onChange={(e) => setBorrador(e.target.checked)} />}
              label="Notas en borrador"
              sx={{ minHeight: 44 }}
            />
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}>
              Calificas con calma y el alumno no ve nada (ni la nota, ni el comentario, ni la rúbrica) hasta que pulsas «Publicar notas». Devolver para corregir sí le llega al momento.
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
        {tarea.notasEnBorrador && (
          <Button variant="outlined" onClick={() => void publicar()} disabled={publicando || guardando} sx={{ mr: 'auto' }}>
            {publicando ? 'Publicando…' : 'Publicar notas'}
          </Button>
        )}
        <Button onClick={() => onCerrar(false)} disabled={guardando}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={() => void guardar()} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
