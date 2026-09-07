'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import dayjs, { type Dayjs } from 'dayjs';
import type { CursoConTareas, EventoCalendarioConCurso } from '@escuela/dominio';

import {
  EstadoError,
  EstadoVacio,
  FilasEsqueleto,
  Pagina,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  aulaEscolar,
  calendarioEscolar,
  docentesEscolares,
  idsDeMisCursos,
  type AlcanceDocente,
} from '../../lib/api';

import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  fechaLarga,
  franja,
  mesYAnio,
  porDia,
  rangoDeLaRejilla,
  rejillaDeMes,
} from './_piezas/mes';
import { fechaEscolarDeHoy, instanteEscolar } from '../../lib/reloj';

/**
 * Calendario escolar.
 *
 * ── Lo que había ──
 *
 * Una lista de tarjetas con una fecha escrita dentro. Eso no es un calendario:
 * es un listado ordenado por fecha. La pregunta que se le hace a un calendario
 * es «¿qué hay el martes?» o «¿cuántos días de suspensión tiene este mes?», y
 * ninguna de las dos se contesta leyendo veintidós tarjetas en columna.
 *
 * ── Lo que hace esta ──
 *
 * Una rejilla de mes de verdad —lunes a domingo, con el relleno de los meses
 * vecinos— y un panel del día elegido. Sin librería de calendario: la
 * aritmética está en `_piezas/mes.ts` y son treinta líneas con `dayjs`, que ya
 * estaba instalado. Una librería aquí traería su propio tema, su propio idioma
 * y su propio modelo de accesibilidad, y habría que pelearse con los tres.
 *
 * ── Dos cosas que hay que saber ──
 *
 * - El día de un evento es su día LOCAL, no los diez primeros caracteres del
 *   ISO. Está explicado en `_piezas/mes.ts` y es la clase de error que solo se
 *   ve en las juntas de las seis de la tarde.
 * - El filtro «solo mis materias» pregunta a `GET /docentes/mis-cursos`, que es
 *   quien sabe de verdad qué materias da uno: `DocenteCurso`, con papel y
 *   vigencia. Aquí decía que `GET /cursos` devolvía el plantel entero al
 *   docente y se filtraba por `Curso.docenteUsuarioId`; dejó de ser cierto en
 *   S3-ACADEMICO, y mientras tanto un auxiliar o un suplente veía su propio
 *   ámbito «mías» vacío y sus eventos sin resaltar. (T0-DOCENTE-ALCANCE.)
 */

/** Cuántos eventos caben en una casilla antes de resumir. */
const POR_CASILLA = 3;

type Ambito = 'todo' | 'plantel' | 'mias';

export default function PantallaCalendario() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const puedeCrear = permisos.puedeDarClase;

  const [ancla, setAncla] = React.useState<Dayjs>(() => dayjs().startOf('month'));
  // «Hoy» es hoy en el plantel, no en el reloj del navegador: a las 19:00 de
  // México ya es el día siguiente en buena parte del mundo, y el calendario
  // abría en el día equivocado para quien mira desde fuera.
  const [diaElegido, setDiaElegido] = React.useState<string>(() => fechaEscolarDeHoy());

  const [eventos, setEventos] = React.useState<EventoCalendarioConCurso[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cursos, setCursos] = React.useState<CursoConTareas[]>([]);
  const [ambito, setAmbito] = React.useState<Ambito>('todo');
  /** Qué materias da quien mira, según `DocenteCurso`. `null` = todavía no se sabe. */
  const [alcance, setAlcance] = React.useState<AlcanceDocente | null>(null);

  // ── Alta ─────────────────────────────────────────────────────────────────
  const [abriendoAlta, setAbriendoAlta] = React.useState(false);
  const [titulo, setTitulo] = React.useState('');
  const [desdeHora, setDesdeHora] = React.useState('09:00');
  const [hastaHora, setHastaHora] = React.useState('10:00');
  const [cursoNuevo, setCursoNuevo] = React.useState('');
  const [creando, setCreando] = React.useState(false);

  const rango = React.useMemo(() => rangoDeLaRejilla(ancla), [ancla]);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setEventos(await calendarioEscolar.eventos(tenantId, rango.desde, rango.hasta));
    } catch (e) {
      setEventos([]);
      setError(e);
    }
  }, [tenantId, rango.desde, rango.hasta]);

  React.useEffect(() => {
    setEventos(null);
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    // Solo quien puede crear necesita la lista de materias: al TUTOR el aula
    // le contesta con las de sus hijos y el desplegable no le sirve de nada.
    if (!tenantId || !puedeCrear) return;
    aulaEscolar
      .cursos(tenantId)
      .then(setCursos)
      .catch(() => setCursos([]));
  }, [tenantId, puedeCrear]);

  React.useEffect(() => {
    // Mismo gesto que arriba: `puedeCrear` es ADMIN/DIRECTOR/DOCENTE, que son
    // justo los roles que `DocentesController` deja preguntar. Al TUTOR le
    // devolvería un 403.
    if (!tenantId || !puedeCrear) return;
    let cancelado = false;
    docentesEscolares
      .misCursos(tenantId)
      .then((a) => {
        if (!cancelado) setAlcance(a);
      })
      .catch(() => {
        if (!cancelado) setAlcance(null);
      });
    return () => {
      cancelado = true;
    };
  }, [tenantId, puedeCrear]);

  /** Los cursos que da quien pregunta. Ver la nota de la cabecera. */
  const idsMisCursos = React.useMemo(() => idsDeMisCursos(alcance), [alcance]);

  const visibles = React.useMemo(() => {
    const lista = eventos ?? [];
    if (ambito === 'plantel') return lista.filter((e) => e.cursoId === null);
    if (ambito === 'mias') return lista.filter((e) => e.cursoId && idsMisCursos.has(e.cursoId));
    return lista;
  }, [eventos, ambito, idsMisCursos]);

  const casillas = React.useMemo(() => rejillaDeMes(ancla), [ancla]);
  const mapa = React.useMemo(() => porDia(visibles), [visibles]);
  const delDia = mapa.get(diaElegido) ?? [];

  const enElMes = React.useMemo(
    () => casillas.filter((c) => c.delMes).reduce((n, c) => n + (mapa.get(c.clave)?.length ?? 0), 0),
    [casillas, mapa],
  );

  function irA(meses: number) {
    setAncla((a) => a.add(meses, 'month'));
  }

  function volverAHoy() {
    const hoy = fechaEscolarDeHoy();
    setAncla(dayjs(hoy).startOf('month'));
    setDiaElegido(hoy);
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantId || !titulo.trim()) return;

    // Las nueve que teclea quien da de alta la junta son las nueve DEL
    // COLEGIO. `dayjs('2026-09-04T09:00')` las interpreta en la zona del
    // navegador y desde fuera de México eso crea el evento a otra hora.
    const inicia = instanteEscolar(diaElegido, desdeHora);
    const termina = instanteEscolar(diaElegido, hastaHora);
    if (!(new Date(termina) > new Date(inicia))) {
      aviso.aviso('La hora de fin tiene que ser posterior a la de inicio.');
      return;
    }

    setCreando(true);
    try {
      await calendarioEscolar.crearEvento(tenantId, {
        titulo: titulo.trim(),
        inicia,
        termina,
        cursoId: cursoNuevo || undefined,
      });
      aviso.exito(`«${titulo.trim()}» quedó el ${fechaLarga(diaElegido)}`);
      setTitulo('');
      setCursoNuevo('');
      setAbriendoAlta(false);
      await cargar();
    } catch (err) {
      aviso.desdeError(err);
    } finally {
      setCreando(false);
    }
  }

  if (!tenantId) {
    return (
      <Pagina titulo="Calendario">
        <EstadoVacio
          titulo="Tu usuario no tiene colegio asignado"
          descripcion="El calendario es de un plantel. Pide a administración que te asocie a uno."
        />
      </Pagina>
    );
  }

  const cargando = eventos === null;

  return (
    <Pagina
      titulo="Calendario"
      descripcion={
        permisos.esTutor
          ? 'Los eventos del plantel y los de las materias de tus hijos. Elige un día para ver el detalle.'
          : 'Juntas, exámenes, suspensiones y ceremonias del plantel. Elige un día para ver el detalle o para dar de alta un evento.'
      }
      acciones={
        <Stack direction="row" spacing={0.5} alignItems="center">
          <IconButton onClick={() => irA(-1)} aria-label="Mes anterior">
            <ChevronLeftIcon />
          </IconButton>
          <Typography
            component="p"
            sx={{
              minWidth: 170,
              textAlign: 'center',
              fontWeight: 700,
              textTransform: 'capitalize',
            }}
          >
            {mesYAnio(ancla)}
          </Typography>
          <IconButton onClick={() => irA(1)} aria-label="Mes siguiente">
            <ChevronRightIcon />
          </IconButton>
          <Button size="small" onClick={volverAHoy}>
            Hoy
          </Button>
        </Stack>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {puedeCrear && cursos.length > 0 && (
        <Card component="search" aria-label="Filtro del calendario">
          <CardContent sx={{ py: 1.5 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
              <TextField
                select
                size="small"
                label="Mostrar"
                value={ambito}
                onChange={(e) => setAmbito(e.target.value as Ambito)}
                sx={{ minWidth: 240 }}
              >
                <MenuItem value="todo">Todo el calendario</MenuItem>
                <MenuItem value="plantel">Solo eventos del plantel</MenuItem>
                <MenuItem value="mias">Solo mis materias</MenuItem>
              </TextField>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {ambito !== 'mias'
                  ? `${enElMes} ${enElMes === 1 ? 'evento' : 'eventos'} en ${mesYAnio(ancla)}.`
                  : alcance === null
                    ? 'Preguntando qué materias das…'
                    : `Das ${idsMisCursos.size} ${idsMisCursos.size === 1 ? 'materia' : 'materias'} ahora mismo. Se está ocultando el resto del calendario del plantel; para verlo entero, elige «Todo el calendario».`}
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          // El panel del día va al lado en escritorio y debajo en el teléfono:
          // en 375 px una rejilla de siete columnas ya ocupa todo el ancho.
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px' },
          alignItems: 'start',
        }}
      >
        {/* ── Rejilla del mes ─────────────────────────────────────────────── */}
        <Card>
          <Box className="ae-scroll-fino" sx={{ width: '100%', overflowX: 'auto' }}>
            <Box
              component="table"
              aria-label={`Calendario de ${mesYAnio(ancla)}`}
              sx={{
                width: '100%',
                // Siete columnas legibles: por debajo de esto los números se
                // pisan con los eventos y la tarjeta se desplaza dentro de sí
                // misma, que es lo correcto — la página no se tuerce.
                minWidth: 560,
                borderCollapse: 'collapse',
                tableLayout: 'fixed',
                '& th': {
                  padding: '8px 4px',
                  fontSize: '0.75rem',
                  letterSpacing: 'var(--ae-tracking-ancho)',
                  textTransform: 'uppercase',
                  color: 'var(--ae-texto-suave)',
                  borderBottom: '1px solid var(--ae-borde)',
                },
                '& td': { padding: 0, border: '1px solid var(--ae-borde)', verticalAlign: 'top' },
              }}
            >
              <thead>
                <tr>
                  {DIAS_SEMANA.map((d, i) => (
                    <th key={d} scope="col">
                      {/* El nombre entero para el lector de pantalla, la
                          inicial para el ojo: siete «Miércoles» no caben. */}
                      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                        {d}
                      </Box>
                      <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                        {DIAS_SEMANA_CORTOS[i]}
                      </Box>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: casillas.length / 7 }, (_, semana) => (
                  <tr key={semana}>
                    {casillas.slice(semana * 7, semana * 7 + 7).map((c) => {
                      const delDiaCasilla = mapa.get(c.clave) ?? [];
                      const elegido = c.clave === diaElegido;
                      return (
                        <Box component="td" key={c.clave}>
                          <Box
                            component="button"
                            type="button"
                            onClick={() => setDiaElegido(c.clave)}
                            aria-pressed={elegido}
                            aria-label={`${fechaLarga(c.clave)}. ${
                              delDiaCasilla.length === 0
                                ? 'Sin eventos'
                                : `${delDiaCasilla.length} ${delDiaCasilla.length === 1 ? 'evento' : 'eventos'}`
                            }`}
                            sx={{
                              all: 'unset',
                              boxSizing: 'border-box',
                              display: 'block',
                              width: '100%',
                              minHeight: { xs: 76, sm: 104 },
                              p: 0.75,
                              cursor: 'pointer',
                              bgcolor: elegido
                                ? 'var(--ae-primario-fondo)'
                                : c.finDeSemana
                                  ? 'var(--ae-superficie-hundida)'
                                  : 'transparent',
                              // El mes vecino se atenúa en vez de esconderse:
                              // el 1 de octubre existe y a veces hay junta.
                              opacity: c.delMes ? 1 : 0.45,
                              outlineOffset: '-3px',
                              '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
                              '&:focus-visible': {
                                outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                              },
                            }}
                          >
                            <Box
                              component="span"
                              className="ae-cifras"
                              sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minWidth: 24,
                                height: 24,
                                borderRadius: 'var(--ae-radio-pill)',
                                fontSize: '0.8125rem',
                                fontWeight: c.esHoy ? 700 : 500,
                                bgcolor: c.esHoy ? 'var(--ae-primario)' : 'transparent',
                                // `--ae-primario-contraste`, no
                                // `--ae-texto-invertido`. El segundo es blanco
                                // pase lo que pase; el primero es lo que el
                                // sistema calcula que SE LEE sobre el relleno
                                // de esta marca. Con la marca amarilla de
                                // `prueba-hostil.css` el blanco daba 1.31:1 y
                                // el número de hoy desaparecía justo en la
                                // casilla que más se mira.
                                color: c.esHoy ? 'var(--ae-primario-contraste)' : 'inherit',
                              }}
                            >
                              {c.dia}
                            </Box>

                            <Stack spacing={0.25} sx={{ mt: 0.5 }}>
                              {delDiaCasilla.slice(0, POR_CASILLA).map((ev) => (
                                <Box
                                  key={ev.id}
                                  sx={{
                                    fontSize: '0.6875rem',
                                    lineHeight: 1.3,
                                    px: 0.5,
                                    py: 0.25,
                                    borderRadius: 'var(--ae-radio-sm)',
                                    // Los eventos de una materia y los del
                                    // plantel se distinguen sin depender del
                                    // color: los del plantel llevan borde.
                                    bgcolor: ev.cursoId
                                      ? 'var(--ae-primario-fondo)'
                                      : 'var(--ae-aviso-fondo)',
                                    border: ev.cursoId
                                      ? '1px solid transparent'
                                      : '1px solid var(--ae-aviso)',
                                    color: 'var(--ae-texto)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title={ev.titulo}
                                >
                                  {ev.titulo}
                                </Box>
                              ))}
                              {delDiaCasilla.length > POR_CASILLA && (
                                <Box
                                  component="span"
                                  sx={{ fontSize: '0.6875rem', color: 'var(--ae-texto-suave)', px: 0.5 }}
                                >
                                  +{delDiaCasilla.length - POR_CASILLA} más
                                </Box>
                              )}
                            </Stack>
                          </Box>
                        </Box>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </Box>
          </Box>
          {cargando && (
            <Box sx={{ p: 2 }}>
              <FilasEsqueleto n={2} alto={16} />
            </Box>
          )}
        </Card>

        {/* ── Panel del día ───────────────────────────────────────────────── */}
        <Card component="aside" aria-label="Detalle del día elegido">
          <CardContent>
            <Typography variant="h5" component="h2" sx={{ textTransform: 'capitalize' }}>
              {fechaLarga(diaElegido)}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 2 }}>
              {delDia.length === 0
                ? 'Sin nada agendado.'
                : `${delDia.length} ${delDia.length === 1 ? 'evento' : 'eventos'}.`}
            </Typography>

            {cargando ? (
              <FilasEsqueleto n={3} alto={56} />
            ) : delDia.length === 0 ? (
              <EstadoVacio
                enTarjeta={false}
                icono={<EventBusyIcon />}
                titulo="Día libre"
                descripcion={
                  puedeCrear
                    ? 'No hay nada este día. Si toca junta o examen, se da de alta aquí abajo.'
                    : 'No hay nada agendado este día en tu calendario.'
                }
              />
            ) : (
              <Stack spacing={1.5} divider={<Divider flexItem />}>
                {delDia.map((ev) => (
                  <Box key={ev.id}>
                    <Typography sx={{ fontWeight: 600 }}>{ev.titulo}</Typography>
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}
                    >
                      <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {franja(ev)}
                      </Typography>
                      <Chip
                        size="small"
                        variant="outlined"
                        label={ev.curso?.nombre ?? 'Todo el plantel'}
                      />
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}

            {permisos.esTutor && (
              <Alert severity="info" sx={{ mt: 2 }}>
                Solo lectura. Si falta un evento, díselo a dirección o al docente de la materia.
              </Alert>
            )}

            {/* ── Alta en el día elegido ──────────────────────────────────── */}
            {puedeCrear && (
              <Box sx={{ mt: 2 }}>
                {!abriendoAlta ? (
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={() => setAbriendoAlta(true)}
                  >
                    Agendar en este día
                  </Button>
                ) : (
                  <Box component="form" onSubmit={(e) => void crear(e)}>
                    <Stack spacing={1.5}>
                      <Typography variant="subtitle2" component="h3">
                        Nuevo evento el {fechaLarga(diaElegido)}
                      </Typography>
                      <TextField
                        size="small"
                        label="Título"
                        required
                        autoFocus
                        fullWidth
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        helperText="Lo que va a leer una familia en su teléfono."
                      />
                      <Stack direction="row" spacing={1}>
                        <TextField
                          size="small"
                          type="time"
                          label="Empieza"
                          required
                          fullWidth
                          InputLabelProps={{ shrink: true }}
                          value={desdeHora}
                          onChange={(e) => setDesdeHora(e.target.value)}
                        />
                        <TextField
                          size="small"
                          type="time"
                          label="Termina"
                          required
                          fullWidth
                          InputLabelProps={{ shrink: true }}
                          value={hastaHora}
                          onChange={(e) => setHastaHora(e.target.value)}
                        />
                      </Stack>
                      {/* La fecha no es un campo: es el día que está elegido en
                          la rejilla. Dos `datetime-local` para decir «el 20 de
                          septiembre de 6 a 7» era pedir la fecha dos veces. */}
                      <TextField
                        select
                        size="small"
                        label="Materia"
                        fullWidth
                        SelectProps={{ displayEmpty: true }}
                        InputLabelProps={{ shrink: true }}
                        value={cursoNuevo}
                        onChange={(e) => setCursoNuevo(e.target.value)}
                        helperText="Sin materia lo ve todo el plantel, incluidas todas las familias."
                      >
                        <MenuItem value="">Todo el plantel</MenuItem>
                        {cursos.map((c) => (
                          <MenuItem key={c.id} value={c.id}>
                            {c.nombre} · {c.grupo.nombre}
                          </MenuItem>
                        ))}
                      </TextField>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button onClick={() => setAbriendoAlta(false)} disabled={creando}>
                          Cancelar
                        </Button>
                        <Button
                          type="submit"
                          variant="contained"
                          startIcon={<EventAvailableIcon />}
                          disabled={creando || !titulo.trim()}
                        >
                          {creando ? 'Agendando…' : 'Agendar'}
                        </Button>
                      </Stack>
                    </Stack>
                  </Box>
                )}
              </Box>
            )}
          </CardContent>
        </Card>
      </Box>
    </Pagina>
  );
}
