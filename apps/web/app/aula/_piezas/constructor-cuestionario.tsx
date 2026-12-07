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
import DeleteIcon from '@mui/icons-material/DeleteOutline';

import { Cargando, EstadoError, useAviso, useConfirmar } from '../../../components/ui';
import {
  bancosPreguntas,
  constructorCuestionario,
  type BancoResumen,
  type CuestionarioDelDocente,
  type DificultadPregunta,
  type NivelExamen,
  type PreguntaDelDocente,
} from '../../../lib/api';
import { DIFICULTADES, EditorPregunta, respuestaLegible, tipoLegible } from './editor-pregunta';
import { DialogoEnVivo } from './examen-en-vivo';

/**
 * El maestro convierte una tarea en cuestionario y lo arma: tiempo, mezclar,
 * cuándo ven las respuestas y las preguntas (opción múltiple, verdadero o
 * falso, respuesta corta y numérica). Se califica solo al enviarse.
 *
 * El servidor manda: con alumnos que ya lo abrieron no deja cambiar el tiempo
 * ni el orden, y con envíos no deja tocar preguntas. Aquí se avisa antes para
 * no ofrecer lo que va a rebotar.
 */

const NIVELES: Array<{ valor: NivelExamen; etiqueta: string; detalle: string; listo: boolean }> = [
  { valor: 'ABIERTO', etiqueta: 'Abierto', detalle: 'Web o app, como una tarea. Para repasos.', listo: true },
  {
    valor: 'VIGILADO',
    etiqueta: 'Vigilado',
    detalle: 'A pantalla completa. Si cambia de pestaña o sale, queda anotado y se aplica lo que elijas abajo.',
    listo: true,
  },
  {
    valor: 'BLOQUEADO',
    etiqueta: 'Bloqueado',
    detalle: 'Solo en la app, un dispositivo, sin salir ni capturas. Llega con el modo examen de la app.',
    listo: false,
  },
  {
    valor: 'BLOQUEADO_SALON',
    etiqueta: 'Bloqueado en el salón',
    detalle: 'Lo mismo, más el código del pizarrón que cambia cada 30 s. Llega con la app.',
    listo: false,
  },
];
const AL_SALIR: Array<{ valor: 'PAUSAR' | 'ANOTAR' | 'ENTREGAR'; etiqueta: string }> = [
  { valor: 'PAUSAR', etiqueta: 'Pausar hasta que yo lo deje seguir' },
  { valor: 'ANOTAR', etiqueta: 'Solo anotarlo' },
  { valor: 'ENTREGAR', etiqueta: 'Entregar lo que lleve' },
];
const CUANDO: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'AL_CERRAR', etiqueta: 'Cuando cierre la tarea' },
  { valor: 'AL_ENVIAR', etiqueta: 'En cuanto envíen' },
  { valor: 'NUNCA', etiqueta: 'Nunca' },
];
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
  const [nivel, setNivel] = React.useState<NivelExamen>('ABIERTO');
  const [alSalir, setAlSalir] = React.useState<'PAUSAR' | 'ANOTAR' | 'ENTREGAR'>('PAUSAR');
  const [unaPorPantalla, setUnaPorPantalla] = React.useState(false);
  const [sinRegresar, setSinRegresar] = React.useState(false);
  const [viendoEnVivo, setViendoEnVivo] = React.useState(false);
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
        setNivel(c.nivel ?? 'ABIERTO');
        setAlSalir(c.alSalir ?? 'PAUSAR');
        setUnaPorPantalla(c.unaPorPantalla ?? false);
        setSinRegresar(c.sinRegresar ?? false);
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
    mostrar !== cuest.mostrarRespuestas ||
    nivel !== (cuest.nivel ?? 'ABIERTO') ||
    alSalir !== (cuest.alSalir ?? 'PAUSAR') ||
    unaPorPantalla !== (cuest.unaPorPantalla ?? false) ||
    (unaPorPantalla && sinRegresar) !== (cuest.sinRegresar ?? false);

  async function guardarAjustes() {
    setGuardandoAjustes(true);
    try {
      await constructorCuestionario.configurar(tenantId, tarea.id, {
        minutos: minutosNum,
        mezclar,
        mostrarRespuestas: mostrar,
        nivel,
        alSalir,
        unaPorPantalla,
        sinRegresar: unaPorPantalla && sinRegresar,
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
              <Typography variant="subtitle2" component="h3" sx={{ mt: 2.5, mb: 1 }}>
                ¿Qué tan cerrado va?
              </Typography>
              <RadioGroup
                value={nivel}
                onChange={(e) => setNivel(e.target.value as NivelExamen)}
                sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}
              >
                {NIVELES.map((n) => (
                  <Paper
                    key={n.valor}
                    variant="outlined"
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderWidth: nivel === n.valor ? 2 : 1,
                      borderColor: nivel === n.valor ? 'primary.main' : undefined,
                      opacity: n.listo ? 1 : 0.6,
                    }}
                  >
                    <FormControlLabel
                      value={n.valor}
                      disabled={!n.listo}
                      control={<Radio size="small" />}
                      sx={{ alignItems: 'flex-start', m: 0, width: '100%' }}
                      label={
                        <Box sx={{ pt: 0.75 }}>
                          <Typography variant="body2" fontWeight={600}>
                            {n.etiqueta}
                          </Typography>
                          <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {n.detalle}
                          </Typography>
                        </Box>
                      }
                    />
                  </Paper>
                ))}
              </RadioGroup>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 1.5 }} alignItems={{ sm: 'center' }}>
                <TextField
                  select
                  size="small"
                  label="Si sale del examen"
                  value={alSalir}
                  disabled={nivel === 'ABIERTO'}
                  onChange={(e) => setAlSalir(e.target.value as 'PAUSAR' | 'ANOTAR' | 'ENTREGAR')}
                  sx={{ width: { xs: '100%', sm: 300 } }}
                >
                  {AL_SALIR.map((a) => (
                    <MenuItem key={a.valor} value={a.valor}>
                      {a.etiqueta}
                    </MenuItem>
                  ))}
                </TextField>
                <FormControlLabel
                  control={<Switch checked={unaPorPantalla} onChange={(e) => setUnaPorPantalla(e.target.checked)} />}
                  label="Una pregunta por pantalla"
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={unaPorPantalla && sinRegresar}
                      disabled={!unaPorPantalla}
                      onChange={(e) => setSinRegresar(e.target.checked)}
                    />
                  }
                  label="Sin regresar"
                />
              </Stack>
              <Box sx={{ mt: 1.5 }}>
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
                {cuest && (
                  <Button sx={{ ml: 1 }} onClick={() => setViendoEnVivo(true)}>
                    Ver en vivo
                  </Button>
                )}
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
                    {(cuest.sorteos ?? []).length > 0
                      ? 'Sin preguntas fijas: a cada alumno le tocan solo las del banco.'
                      : 'Todavía no tiene preguntas. Agrega al menos una o sortea del banco de preguntas.'}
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
                  <EditorPregunta
                    alCancelar={() => setAgregando(false)}
                    alEnviar={async (p) => {
                      await constructorCuestionario.agregarPregunta(tenantId, tarea.id, {
                        ...p,
                        orden: cuest.preguntas.length,
                      });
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
            {cuest && (
              <SorteoDelBanco
                tenantId={tenantId}
                tareaId={tarea.id}
                reglas={cuest.sorteos ?? []}
                alCambiar={async () => {
                  setCambio(true);
                  await cargar();
                }}
              />
            )}
          </Stack>
        )}
        {viendoEnVivo && (
          <DialogoEnVivo tenantId={tenantId} tarea={tarea} onCerrar={() => setViendoEnVivo(false)} />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(cambio)}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * «A cada alumno le tocan N de este banco». Las reglas se guardan todas
 * juntas; el servidor revisa que el banco alcance.
 */
function SorteoDelBanco({
  tenantId,
  tareaId,
  reglas,
  alCambiar,
}: {
  tenantId: string;
  tareaId: string;
  reglas: NonNullable<CuestionarioDelDocente['sorteos']>;
  alCambiar: () => Promise<void>;
}) {
  const aviso = useAviso();
  const [bancos, setBancos] = React.useState<BancoResumen[] | null>(null);
  const [bancoId, setBancoId] = React.useState('');
  const [cantidad, setCantidad] = React.useState('5');
  const [dificultad, setDificultad] = React.useState<DificultadPregunta | ''>('');
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    bancosPreguntas
      .listar(tenantId)
      .then(setBancos)
      .catch(() => setBancos([]));
  }, [tenantId]);

  const actuales = reglas.map((r) => ({
    bancoId: r.bancoId,
    cantidad: r.cantidad,
    dificultad: r.dificultad,
    tema: r.tema,
  }));
  const cantidadNum = Number(cantidad);
  const total = reglas.reduce((s, r) => s + r.cantidad, 0);

  async function guardar(nuevas: typeof actuales) {
    setGuardando(true);
    try {
      await constructorCuestionario.definirSorteo(tenantId, tareaId, nuevas);
      await alCambiar();
      setBancoId('');
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const etiquetaDificultad = (d: DificultadPregunta | null) =>
    d ? DIFICULTADES.find((x) => x.valor === d)?.etiqueta.toLowerCase() : 'cualquier dificultad';

  return (
    <Box>
      <Stack direction="row" alignItems="baseline" sx={{ mb: 1 }}>
        <Typography variant="subtitle2" component="h3" sx={{ flex: 1 }}>
          Sorteo del banco de preguntas
        </Typography>
        <Button size="small" href="/aula/banco" target="_blank">
          Abrir mis bancos
        </Button>
      </Stack>
      <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)', mb: 1 }}>
        A cada alumno le tocan preguntas distintas del banco, además de las fijas de arriba. Dos compañeros juntos casi
        nunca ven el mismo examen.
      </Typography>
      {reglas.length > 0 && (
        <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mb: 1 }}>
          {reglas.map((r, i) => (
            <li key={r.id}>
              {i > 0 && <Divider component="div" />}
              <Stack direction="row" alignItems="center" sx={{ pl: 2, pr: 1, py: 1 }}>
                <Typography variant="body2" sx={{ flex: 1 }}>
                  <b>{r.cantidad}</b> de «{r.banco.nombre}», {etiquetaDificultad(r.dificultad)}
                  {r.tema ? `, tema ${r.tema}` : ''}
                </Typography>
                <IconButton
                  aria-label={`Quitar la regla ${i + 1}`}
                  disabled={guardando}
                  onClick={() => void guardar(actuales.filter((_, j) => j !== i))}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Stack>
            </li>
          ))}
        </Paper>
      )}
      {reglas.length > 0 && (
        <Typography variant="caption" component="p" className="ae-cifras" sx={{ mb: 1, color: 'var(--ae-texto-suave)' }}>
          Cada alumno recibe {total} {total === 1 ? 'pregunta' : 'preguntas'} del banco.
        </Typography>
      )}
      {bancos !== null && bancos.length === 0 ? (
        <Alert severity="info">
          Todavía no tienes bancos de preguntas. <a href="/aula/banco">Crea uno</a> y vuelve aquí.
        </Alert>
      ) : (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField
            select
            size="small"
            label="Banco"
            value={bancoId}
            onChange={(e) => setBancoId(e.target.value)}
            sx={{ minWidth: 220, flex: 1 }}
          >
            {(bancos ?? []).map((b) => (
              <MenuItem key={b.id} value={b.id}>
                {b.nombre} ({b.preguntas}){b.mio ? '' : ' · compartido'}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Cuántas"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            inputProps={{ inputMode: 'numeric' }}
            sx={{ width: { xs: '100%', sm: 100 } }}
          />
          <TextField
            select
            size="small"
            label="Dificultad"
            value={dificultad}
            onChange={(e) => setDificultad(e.target.value as DificultadPregunta | '')}
            sx={{ width: { xs: '100%', sm: 160 } }}
          >
            <MenuItem value="">Cualquiera</MenuItem>
            {DIFICULTADES.map((d) => (
              <MenuItem key={d.valor} value={d.valor}>
                {d.etiqueta}
              </MenuItem>
            ))}
          </TextField>
          <Button
            variant="outlined"
            disabled={!bancoId || !(Number.isInteger(cantidadNum) && cantidadNum >= 1 && cantidadNum <= 100) || guardando}
            onClick={() =>
              void guardar([...actuales, { bancoId, cantidad: cantidadNum, dificultad: dificultad || null, tema: null }])
            }
          >
            Sortear
          </Button>
        </Stack>
      )}
    </Box>
  );
}
