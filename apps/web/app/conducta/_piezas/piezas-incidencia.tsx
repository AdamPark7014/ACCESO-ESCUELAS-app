'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';

import { useAviso } from '../../../components/ui';
import {
  ErrorApi,
  incidencias,
  type GravedadIncidencia,
  type Incidencia,
  type NuevaIncidencia,
  type TipoIncidencia,
} from '../../../lib/api';
import { fechaMedia, hora } from '../../../lib/reloj';
import { ahoraParaInput, ESTADO_LEGIBLE, familiaSabe, GRAVEDAD_LEGIBLE, TIPO_LEGIBLE } from './incidencias';
import { TACTIL } from './tactil';

const COLOR_GRAVEDAD: Record<GravedadIncidencia, 'default' | 'warning' | 'error'> = {
  LEVE: 'default',
  MODERADA: 'warning',
  GRAVE: 'error',
};

/** Una incidencia en la bandeja o en el expediente: se lee de un vistazo y se abre con un toque. */
export function TarjetaIncidencia({
  i,
  conAlumno = true,
  onAbrir,
}: {
  i: Incidencia;
  conAlumno?: boolean;
  onAbrir: () => void;
}) {
  return (
    <Card>
      <CardActionArea onClick={onAbrir} sx={{ '&:hover': { backgroundColor: 'var(--ae-superficie-hundida)' } }}>
        <CardContent>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75, mb: 1 }} alignItems="center">
            <Chip size="small" color={COLOR_GRAVEDAD[i.gravedad]} variant={i.gravedad === 'LEVE' ? 'outlined' : 'filled'} label={GRAVEDAD_LEGIBLE[i.gravedad]} />
            <Chip size="small" variant="outlined" label={TIPO_LEGIBLE[i.tipo]} />
            <Chip size="small" variant="outlined" color={i.estado === 'CERRADA' ? 'success' : 'default'} label={ESTADO_LEGIBLE[i.estado]} />
          </Stack>
          {conAlumno && (
            <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
              {i.alumno.nombre}
              {i.alumno.grupo && (
                <Typography component="span" variant="body2" sx={{ color: 'var(--ae-texto-suave)', ml: 1 }}>
                  {i.alumno.grupo}
                </Typography>
              )}
            </Typography>
          )}
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={i.descripcion}>
            {i.descripcion}
          </Typography>
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-suave)' }}>
            {fechaMedia(i.ocurrioEn)} a las {hora(i.ocurrioEn)}
            {i.lugar ? ` · ${i.lugar}` : ''}
            {' · '}
            {familiaSabe(i)}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

/**
 * El detalle con lo que cada quien puede hacer: seguimiento, avisar a la
 * familia, cerrar (escuela) o «Enterado» (familia). Lo que no puede hacer no
 * se pinta; el servidor decide (`puede`).
 */
export function DialogoIncidencia({
  tenantId,
  incidencia,
  onCerrar,
  onCambio,
}: {
  tenantId: string;
  incidencia: Incidencia;
  onCerrar: () => void;
  onCambio: (i: Incidencia) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const i = incidencia;
  const [nota, setNota] = React.useState('');
  const [cierre, setCierre] = React.useState('');
  const [cerrando, setCerrando] = React.useState(false);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  async function hacer(que: string, f: () => Promise<Incidencia>, exito: string) {
    setOcupado(que);
    try {
      const r = await f();
      onCambio(r);
      aviso.exito(exito);
      return true;
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 409) aviso.aviso(e.message);
      else aviso.desdeError(e);
      return false;
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Dialog open onClose={ocupado ? undefined : onCerrar} fullWidth maxWidth="sm" fullScreen={telefono}>
      <DialogTitle>
        {TIPO_LEGIBLE[i.tipo]} · {i.alumno.nombre}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            <Chip size="small" color={COLOR_GRAVEDAD[i.gravedad]} label={GRAVEDAD_LEGIBLE[i.gravedad]} />
            <Chip size="small" variant="outlined" label={ESTADO_LEGIBLE[i.estado]} />
            <Chip size="small" variant="outlined" label={familiaSabe(i)} />
          </Stack>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {fechaMedia(i.ocurrioEn)} a las {hora(i.ocurrioEn)}
            {i.lugar ? ` · ${i.lugar}` : ''}
            {i.reportadaPor ? ` · lo reportó ${i.reportadaPor}` : ''}
          </Typography>
          <Box>
            <Typography variant="subtitle2" component="h3">Qué pasó</Typography>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{i.descripcion}</Typography>
          </Box>
          {i.medidas && (
            <Box>
              <Typography variant="subtitle2" component="h3">Qué se hizo en el momento</Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{i.medidas}</Typography>
            </Box>
          )}
          {i.seguimientos.length > 0 && (
            <Box>
              <Typography variant="subtitle2" component="h3">Seguimiento</Typography>
              <Stack spacing={1} divider={<Divider flexItem />} sx={{ mt: 1 }}>
                {i.seguimientos.map((s) => (
                  <Box key={s.id}>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{s.texto}</Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {s.autor ?? 'Alguien de la escuela'} · {fechaMedia(s.creadoEn)} a las {hora(s.creadoEn)}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
          {i.estado === 'CERRADA' && (
            <Alert severity="success">
              <AlertTitle>Cerrada{i.cerradaEn ? ` el ${fechaMedia(i.cerradaEn)}` : ''}</AlertTitle>
              <Box sx={{ whiteSpace: 'pre-line' }}>{i.cierre}</Box>
            </Alert>
          )}

          {i.puede.seguimiento && !cerrando && (
            <Stack spacing={1}>
              <TextField label="Nota de seguimiento" value={nota} onChange={(e) => setNota(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />
              <Box>
                <Button
                  variant="outlined"
                  disabled={!nota.trim() || ocupado !== null}
                  sx={TACTIL}
                  onClick={() => void hacer('nota', () => incidencias.seguimiento(tenantId, i.id, nota.trim()), 'Nota agregada.').then((ok) => ok && setNota(''))}
                >
                  {ocupado === 'nota' ? 'Guardando…' : 'Agregar nota'}
                </Button>
              </Box>
            </Stack>
          )}
          {cerrando && (
            <TextField label="Cómo se resolvió" helperText="Queda en el expediente y la familia lo ve si se le avisó." value={cierre} onChange={(e) => setCierre(e.target.value)} multiline minRows={3} autoFocus inputProps={{ maxLength: 1000 }} />
          )}
          {i.puede.avisar && (
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              Al avisar, la familia recibe un mensaje sin el detalle y lo lee aquí con su sesión. Las notas de seguimiento no las ve.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onCerrar} disabled={ocupado !== null} sx={TACTIL}>
          {cerrando ? 'Cancelar' : 'Cerrar ventana'}
        </Button>
        {i.puede.avisar && !cerrando && (
          <Button variant="outlined" disabled={ocupado !== null} sx={TACTIL} onClick={() => void hacer('avisar', () => incidencias.avisar(tenantId, i.id), 'Se avisó a la familia.')}>
            {ocupado === 'avisar' ? 'Avisando…' : 'Avisar a la familia'}
          </Button>
        )}
        {i.puede.cerrar && !cerrando && (
          <Button variant="contained" disabled={ocupado !== null} sx={TACTIL} onClick={() => setCerrando(true)}>
            Cerrar incidencia
          </Button>
        )}
        {cerrando && (
          <Button
            variant="contained"
            disabled={cierre.trim().length < 10 || ocupado !== null}
            sx={TACTIL}
            onClick={() => void hacer('cerrar', () => incidencias.cerrar(tenantId, i.id, cierre.trim()), 'Incidencia cerrada.').then((ok) => ok && setCerrando(false))}
          >
            {ocupado === 'cerrar' ? 'Cerrando…' : 'Confirmar cierre'}
          </Button>
        )}
        {i.puede.enterado && (
          <Button variant="contained" disabled={ocupado !== null} sx={TACTIL} onClick={() => void hacer('enterado', () => incidencias.enterado(tenantId, i.id), 'Quedó registrado que estás enterado.')}>
            {ocupado === 'enterado' ? 'Guardando…' : 'Estoy enterado'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

export interface OpcionAlumno {
  id: string;
  nombre: string;
  grupo: string | null;
}

/** Levantar un reporte. Con alumno fijo desde el expediente, o eligiéndolo de la lista. */
export function DialogoReportar({
  tenantId,
  alumnos,
  alumnoFijo,
  onCerrar,
  onCreada,
}: {
  tenantId: string;
  alumnos: OpcionAlumno[];
  alumnoFijo?: OpcionAlumno;
  onCerrar: () => void;
  onCreada: (i: Incidencia) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const [alumno, setAlumno] = React.useState<OpcionAlumno | null>(alumnoFijo ?? null);
  const [tipo, setTipo] = React.useState<TipoIncidencia>('CONDUCTA');
  const [gravedad, setGravedad] = React.useState<GravedadIncidencia>('LEVE');
  const [cuando, setCuando] = React.useState(ahoraParaInput());
  const [lugar, setLugar] = React.useState('');
  const [descripcion, setDescripcion] = React.useState('');
  const [medidas, setMedidas] = React.useState('');
  const [errores, setErrores] = React.useState<string[]>([]);
  const [guardando, setGuardando] = React.useState(false);

  async function guardar() {
    if (!alumno) return setErrores(['Elige al alumno.']);
    setGuardando(true);
    setErrores([]);
    const datos: NuevaIncidencia = {
      alumnoId: alumno.id,
      tipo,
      gravedad,
      // El campo da hora local del aparato; `new Date` la convierte a instante.
      ocurrioEn: new Date(cuando).toISOString(),
      lugar,
      descripcion,
      medidas,
    };
    try {
      const r = await incidencias.crear(tenantId, datos);
      aviso.exito('Reporte guardado. Prefectura y dirección ya lo ven.');
      onCreada(r);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 400) {
        const lista = (e.cuerpo as { errores?: unknown } | undefined)?.errores;
        setErrores(Array.isArray(lista) ? lista.map(String) : [e.message]);
      } else aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="sm" fullScreen={telefono}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <DialogTitle>Reportar una incidencia</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            {errores.length > 0 && (
              <Alert severity="error">
                <AlertTitle>Revisa estos datos</AlertTitle>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {errores.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </Box>
              </Alert>
            )}
            {alumnoFijo ? (
              <Typography variant="body2">
                Alumno: <b>{alumnoFijo.nombre}</b>
              </Typography>
            ) : (
              <Autocomplete
                options={alumnos}
                value={alumno}
                onChange={(_, v) => setAlumno(v)}
                getOptionLabel={(a) => (a.grupo ? `${a.nombre} · ${a.grupo}` : a.nombre)}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                noOptionsText="No hay alumnos con ese nombre en tus grupos"
                renderInput={(p) => <TextField {...p} label="Alumno" />}
              />
            )}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField select label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoIncidencia)} sx={{ flex: 1 }}>
                {(Object.keys(TIPO_LEGIBLE) as TipoIncidencia[]).map((t) => (
                  <MenuItem key={t} value={t}>{TIPO_LEGIBLE[t]}</MenuItem>
                ))}
              </TextField>
              <TextField select label="Gravedad" value={gravedad} onChange={(e) => setGravedad(e.target.value as GravedadIncidencia)} sx={{ flex: 1 }}>
                {(Object.keys(GRAVEDAD_LEGIBLE) as GravedadIncidencia[]).map((g) => (
                  <MenuItem key={g} value={g}>{GRAVEDAD_LEGIBLE[g]}</MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField label="Cuándo pasó" type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
              <TextField label="Dónde" value={lugar} onChange={(e) => setLugar(e.target.value)} inputProps={{ maxLength: 120 }} sx={{ flex: 1 }} />
            </Stack>
            <TextField label="Qué pasó" helperText="Los hechos, sin juicios. Si hay otros alumnos, sin sus nombres completos." value={descripcion} onChange={(e) => setDescripcion(e.target.value)} multiline minRows={3} inputProps={{ maxLength: 2000 }} />
            <TextField label="Qué se hizo en el momento" value={medidas} onChange={(e) => setMedidas(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              La familia no lo ve hasta que prefectura o dirección decidan avisarle.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onCerrar} disabled={guardando} sx={TACTIL}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={guardando} sx={TACTIL}>
            {guardando ? 'Guardando…' : 'Guardar reporte'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
