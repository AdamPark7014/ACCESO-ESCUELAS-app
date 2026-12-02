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
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/DeleteOutline';

import { Cargando, EstadoError, useAviso, useConfirmar } from '../../../components/ui';
import {
  constructorCuestionario,
  type CuestionarioDelDocente,
  type PreguntaDelDocente,
  type TipoPreguntaCuestionario,
} from '../../../lib/api';

/**
 * El maestro convierte una tarea en cuestionario y lo arma: tiempo, mezclar,
 * cuándo ven las respuestas y las preguntas (opción múltiple, verdadero o
 * falso, respuesta corta y numérica). Se califica solo al enviarse.
 *
 * El servidor manda: con alumnos que ya lo abrieron no deja cambiar el tiempo
 * ni el orden, y con envíos no deja tocar preguntas. Aquí se avisa antes para
 * no ofrecer lo que va a rebotar.
 */

const TIPOS: Array<{ valor: TipoPreguntaCuestionario; etiqueta: string }> = [
  { valor: 'OPCION_MULTIPLE', etiqueta: 'Opción múltiple' },
  { valor: 'VERDADERO_FALSO', etiqueta: 'Verdadero o falso' },
  { valor: 'RESPUESTA_CORTA', etiqueta: 'Respuesta corta' },
  { valor: 'NUMERICA', etiqueta: 'Numérica' },
];
const CUANDO: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'AL_CERRAR', etiqueta: 'Cuando cierre la tarea' },
  { valor: 'AL_ENVIAR', etiqueta: 'En cuanto envíen' },
  { valor: 'NUNCA', etiqueta: 'Nunca' },
];
const tipoLegible = (t: string) => TIPOS.find((x) => x.valor === t)?.etiqueta ?? t;

function respuestaLegible(p: PreguntaDelDocente): string {
  const c = p.correcta;
  if (p.tipo === 'OPCION_MULTIPLE' && Array.isArray(c)) {
    return (p.opciones ?? [])
      .filter((o) => (c as string[]).includes(o.id))
      .map((o) => o.texto)
      .join(' · ');
  }
  if (p.tipo === 'VERDADERO_FALSO') return c === true ? 'Verdadero' : 'Falso';
  if (p.tipo === 'RESPUESTA_CORTA' && Array.isArray(c)) return (c as string[]).join(' · ');
  if (p.tipo === 'NUMERICA' && c && typeof c === 'object') {
    const n = c as { valor: number; tolerancia?: number };
    return n.tolerancia ? `${n.valor} ± ${n.tolerancia}` : String(n.valor);
  }
  return '';
}

export function DialogoConstructorCuestionario({
  tenantId,
  tarea,
  onCerrar,
}: {
  tenantId: string;
  tarea: { id: string; titulo: string };
  onCerrar: (cambio: boolean) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [cuest, setCuest] = React.useState<CuestionarioDelDocente | null | undefined>(undefined);
  const [error, setError] = React.useState<unknown>(null);
  const [cambio, setCambio] = React.useState(false);
  const [minutos, setMinutos] = React.useState('');
  const [mezclar, setMezclar] = React.useState(true);
  const [mostrar, setMostrar] = React.useState('AL_CERRAR');
  const [guardandoAjustes, setGuardandoAjustes] = React.useState(false);
  const [agregando, setAgregando] = React.useState(false);

  const cargar = React.useCallback(async () => {
    setError(null);
    try {
      const c = await constructorCuestionario.ver(tenantId, tarea.id);
      setCuest(c);
      if (c) {
        setMinutos(c.minutos === null ? '' : String(c.minutos));
        setMezclar(c.mezclar);
        setMostrar(c.mostrarRespuestas);
      }
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tarea.id]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const minutosNum = minutos.trim() === '' ? null : Number(minutos);
  const minutosMal =
    minutosNum !== null && (!Number.isInteger(minutosNum) || minutosNum < 1 || minutosNum > 300);
  const ajustesCambiados =
    !cuest ||
    minutosNum !== cuest.minutos ||
    mezclar !== cuest.mezclar ||
    mostrar !== cuest.mostrarRespuestas;

  async function guardarAjustes() {
    setGuardandoAjustes(true);
    try {
      await constructorCuestionario.configurar(tenantId, tarea.id, {
        minutos: minutosNum,
        mezclar,
        mostrarRespuestas: mostrar,
      });
      setCambio(true);
      aviso.exito(
        cuest ? 'Ajustes guardados.' : 'Listo: ahora es un cuestionario. Agrega las preguntas.',
      );
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardandoAjustes(false);
    }
  }

  async function borrar(p: PreguntaDelDocente) {
    const r = await confirmar({
      titulo: '¿Quitar esta pregunta?',
      descripcion: p.enunciado,
      textoConfirmar: 'Quitar',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await constructorCuestionario.borrarPregunta(tenantId, tarea.id, p.id);
      setCambio(true);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  const total = (cuest?.preguntas ?? []).reduce((s, p) => s + p.puntos, 0);

  return (
    <Dialog
      open
      onClose={() => onCerrar(cambio)}
      fullScreen={telefono}
      maxWidth="md"
      fullWidth
      aria-labelledby="titulo-constructor"
    >
      <DialogTitle id="titulo-constructor" sx={{ pb: 0.5 }}>
        Cuestionario
        <Typography
          variant="body2"
          component="span"
          sx={{ display: 'block', color: 'var(--ae-texto-suave)' }}
        >
          {tarea.titulo}
        </Typography>
      </DialogTitle>
      <DialogContent>
        {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
        {cuest === undefined && error == null && (
          <Cargando etiqueta="Abriendo el cuestionario…" alto={200} />
        )}
        {cuest !== undefined && (
          <Stack spacing={3} sx={{ pt: 1 }}>
            <Box>
              <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
                Ajustes
              </Typography>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                alignItems={{ sm: 'flex-start' }}
              >
                <TextField
                  size="small"
                  label="Minutos para contestar"
                  value={minutos}
                  onChange={(e) => setMinutos(e.target.value)}
                  inputProps={{ inputMode: 'numeric' }}
                  error={minutosMal}
                  helperText={minutosMal ? 'De 1 a 300' : 'Vacío = sin límite'}
                  sx={{ width: { xs: '100%', sm: 200 } }}
                />
                <TextField
                  select
                  size="small"
                  label="Ven las respuestas"
                  value={mostrar}
                  onChange={(e) => setMostrar(e.target.value)}
                  sx={{ width: { xs: '100%', sm: 240 } }}
                >
                  {CUANDO.map((c) => (
                    <MenuItem key={c.valor} value={c.valor}>
                      {c.etiqueta}
                    </MenuItem>
                  ))}
                </TextField>
                <FormControlLabel
                  control={
                    <Switch checked={mezclar} onChange={(e) => setMezclar(e.target.checked)} />
                  }
                  label="Mezclar el orden"
                  sx={{ mt: { sm: 0.25 } }}
                />
              </Stack>
              <Box sx={{ mt: 1 }}>
                <Button
                  variant={cuest ? 'outlined' : 'contained'}
                  disabled={guardandoAjustes || minutosMal || (Boolean(cuest) && !ajustesCambiados)}
                  onClick={() => void guardarAjustes()}
                >
                  {guardandoAjustes
                    ? 'Guardando…'
                    : cuest
                      ? 'Guardar ajustes'
                      : 'Convertir en cuestionario'}
                </Button>
              </Box>
            </Box>

            {cuest && (
              <Box>
                <Stack direction="row" alignItems="baseline" sx={{ mb: 1 }}>
                  <Typography variant="subtitle2" component="h3" sx={{ flex: 1 }}>
                    Preguntas
                  </Typography>
                  <Typography
                    variant="caption"
                    className="ae-cifras"
                    sx={{ color: 'var(--ae-texto-suave)' }}
                  >
                    {cuest.preguntas.length} · {total} {total === 1 ? 'punto' : 'puntos'}
                  </Typography>
                </Stack>
                {cuest.preguntas.length === 0 ? (
                  <Alert severity="info">
                    Todavía no tiene preguntas. Los alumnos no pueden contestarlo hasta que agregues
                    al menos una.
                  </Alert>
                ) : (
                  <Paper variant="outlined" component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                    {cuest.preguntas.map((p, n) => (
                      <li key={p.id}>
                        {n > 0 && <Divider component="div" />}
                        <Stack
                          direction="row"
                          spacing={1.5}
                          alignItems="flex-start"
                          sx={{ pl: 2, pr: 1, py: 1.25 }}
                        >
                          <Typography
                            variant="body2"
                            className="ae-cifras"
                            sx={{ color: 'var(--ae-texto-suave)', pt: 0.25 }}
                          >
                            {n + 1}.
                          </Typography>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              variant="body2"
                              fontWeight={600}
                              sx={{ wordBreak: 'break-word' }}
                            >
                              {p.enunciado}
                            </Typography>
                            <Typography
                              variant="caption"
                              component="p"
                              sx={{ color: 'var(--ae-texto-suave)' }}
                            >
                              {tipoLegible(p.tipo)} · {p.puntos}{' '}
                              {p.puntos === 1 ? 'punto' : 'puntos'}
                            </Typography>
                            <Typography
                              variant="caption"
                              component="p"
                              sx={{ color: 'var(--ae-exito)' }}
                            >
                              Correcta: {respuestaLegible(p)}
                            </Typography>
                          </Box>
                          <IconButton
                            aria-label={`Quitar la pregunta ${n + 1}`}
                            onClick={() => void borrar(p)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </li>
                    ))}
                  </Paper>
                )}
                {agregando ? (
                  <NuevaPregunta
                    tenantId={tenantId}
                    tareaId={tarea.id}
                    orden={cuest.preguntas.length}
                    alCancelar={() => setAgregando(false)}
                    alGuardar={async () => {
                      setCambio(true);
                      setAgregando(false);
                      await cargar();
                    }}
                  />
                ) : (
                  <Button startIcon={<AddIcon />} onClick={() => setAgregando(true)} sx={{ mt: 1 }}>
                    Agregar pregunta
                  </Button>
                )}
              </Box>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(cambio)}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}

function NuevaPregunta({
  tenantId,
  tareaId,
  orden,
  alCancelar,
  alGuardar,
}: {
  tenantId: string;
  tareaId: string;
  orden: number;
  alCancelar: () => void;
  alGuardar: () => Promise<void>;
}) {
  const aviso = useAviso();
  const [tipo, setTipo] = React.useState<TipoPreguntaCuestionario>('OPCION_MULTIPLE');
  const [enunciado, setEnunciado] = React.useState('');
  const [puntos, setPuntos] = React.useState('1');
  const [opciones, setOpciones] = React.useState<Array<{ id: string; texto: string }>>([
    { id: 'a', texto: '' },
    { id: 'b', texto: '' },
  ]);
  const [correctas, setCorrectas] = React.useState<string[]>([]);
  const [vf, setVf] = React.useState<'true' | 'false' | ''>('');
  const [aceptadas, setAceptadas] = React.useState('');
  const [valor, setValor] = React.useState('');
  const [tolerancia, setTolerancia] = React.useState('0');
  const [guardando, setGuardando] = React.useState(false);

  const puntosNum = Number(puntos.replace(',', '.'));
  const puntosMal = !(puntosNum > 0 && puntosNum <= 100);
  const numero = (t: string) => Number(t.trim().replace(',', '.'));
  const listas = aceptadas
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

  const completa =
    enunciado.trim() !== '' &&
    !puntosMal &&
    (tipo === 'OPCION_MULTIPLE'
      ? opciones.length >= 2 && opciones.every((o) => o.texto.trim()) && correctas.length > 0
      : tipo === 'VERDADERO_FALSO'
        ? vf !== ''
        : tipo === 'RESPUESTA_CORTA'
          ? listas.length > 0
          : valor.trim() !== '' &&
            Number.isFinite(numero(valor)) &&
            numero(tolerancia || '0') >= 0);

  function siguienteId(): string {
    for (let i = 0; i < 26; i++) {
      const id = String.fromCharCode(97 + i);
      if (!opciones.some((o) => o.id === id)) return id;
    }
    return `o${opciones.length}`;
  }

  async function guardar() {
    setGuardando(true);
    try {
      const correcta =
        tipo === 'OPCION_MULTIPLE'
          ? correctas
          : tipo === 'VERDADERO_FALSO'
            ? vf === 'true'
            : tipo === 'RESPUESTA_CORTA'
              ? listas
              : { valor: numero(valor), tolerancia: numero(tolerancia || '0') };
      await constructorCuestionario.agregarPregunta(tenantId, tareaId, {
        tipo,
        enunciado: enunciado.trim(),
        puntos: puntosNum,
        ...(tipo === 'OPCION_MULTIPLE'
          ? {
              opciones: opciones.map((o) => ({
                id: o.id,
                texto: o.texto.trim(),
              })),
            }
          : {}),
        correcta,
        orden,
      });
      await alGuardar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mt: 1.5 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            select
            size="small"
            label="Tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoPreguntaCuestionario)}
            sx={{ width: { xs: '100%', sm: 220 } }}
          >
            {TIPOS.map((t) => (
              <MenuItem key={t.valor} value={t.valor}>
                {t.etiqueta}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Puntos"
            value={puntos}
            onChange={(e) => setPuntos(e.target.value)}
            inputProps={{ inputMode: 'decimal' }}
            error={puntos.trim() !== '' && puntosMal}
            helperText={puntos.trim() !== '' && puntosMal ? 'De 1 a 100' : ' '}
            sx={{ width: { xs: '100%', sm: 120 } }}
          />
        </Stack>
        <TextField
          size="small"
          label="Pregunta"
          multiline
          minRows={2}
          value={enunciado}
          onChange={(e) => setEnunciado(e.target.value)}
          inputProps={{ maxLength: 2000 }}
          autoFocus
        />

        {tipo === 'OPCION_MULTIPLE' && (
          <Box>
            <Typography
              variant="caption"
              component="p"
              sx={{ mb: 0.5, color: 'var(--ae-texto-suave)' }}
            >
              Marca la correcta. Si marcas varias, el alumno tiene que elegirlas todas.
            </Typography>
            <Stack spacing={1}>
              {opciones.map((o, i) => (
                <Stack key={o.id} direction="row" spacing={1} alignItems="center">
                  <Checkbox
                    checked={correctas.includes(o.id)}
                    onChange={(e) =>
                      setCorrectas((c) =>
                        e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id),
                      )
                    }
                    inputProps={{ 'aria-label': `Opción ${i + 1} es correcta` }}
                  />
                  <TextField
                    size="small"
                    fullWidth
                    placeholder={`Opción ${i + 1}`}
                    value={o.texto}
                    onChange={(e) =>
                      setOpciones((xs) =>
                        xs.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)),
                      )
                    }
                    inputProps={{
                      maxLength: 500,
                      'aria-label': `Texto de la opción ${i + 1}`,
                    }}
                  />
                  <IconButton
                    aria-label={`Quitar la opción ${i + 1}`}
                    disabled={opciones.length <= 2}
                    onClick={() => {
                      setOpciones((xs) => xs.filter((x) => x.id !== o.id));
                      setCorrectas((c) => c.filter((x) => x !== o.id));
                    }}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
            <Button
              size="small"
              startIcon={<AddIcon />}
              disabled={opciones.length >= 8}
              onClick={() => setOpciones((xs) => [...xs, { id: siguienteId(), texto: '' }])}
              sx={{ mt: 0.5 }}
            >
              Otra opción
            </Button>
          </Box>
        )}

        {tipo === 'VERDADERO_FALSO' && (
          <RadioGroup row value={vf} onChange={(e) => setVf(e.target.value as 'true' | 'false')}>
            <FormControlLabel value="true" control={<Radio />} label="Es verdadero" />
            <FormControlLabel value="false" control={<Radio />} label="Es falso" />
          </RadioGroup>
        )}

        {tipo === 'RESPUESTA_CORTA' && (
          <TextField
            size="small"
            label="Respuestas aceptadas"
            multiline
            minRows={2}
            value={aceptadas}
            onChange={(e) => setAceptadas(e.target.value)}
            helperText="Una por renglón. No importan mayúsculas ni acentos."
          />
        )}

        {tipo === 'NUMERICA' && (
          <Stack direction="row" spacing={2}>
            <TextField
              size="small"
              label="Valor correcto"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              inputProps={{ inputMode: 'decimal' }}
              sx={{ flex: 1 }}
            />
            <TextField
              size="small"
              label="Tolerancia (±)"
              value={tolerancia}
              onChange={(e) => setTolerancia(e.target.value)}
              inputProps={{ inputMode: 'decimal' }}
              sx={{ flex: 1 }}
            />
          </Stack>
        )}

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={alCancelar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={!completa || guardando}
            onClick={() => void guardar()}
          >
            {guardando ? 'Guardando…' : 'Agregar'}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
