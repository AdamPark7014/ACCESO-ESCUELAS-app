'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import LinkIcon from '@mui/icons-material/Link';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import PercentIcon from '@mui/icons-material/Percent';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SearchIcon from '@mui/icons-material/Search';
import SyncIcon from '@mui/icons-material/Sync';
import { esES } from '@mui/x-data-grid/locales';
import type { GrupoConCiclo, MarcajeAsistencia } from '@escuela/dominio';

import {
  EstadoError,
  EstadoVacio,
  EtiquetaAcceso,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  usePermisos,
  type EstadoAcceso,
  type GridColDef,
} from '../../components/ui';
import { asistenciaEscolar, esProhibido } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

import { ESTADOS, useFiltros } from './_piezas/filtros';
import {
  SIN_GRUPO,
  construirPase,
  gruposMudos,
  nivelLegible,
  porGrupo,
  porcentaje,
  totalizar,
  type AlumnoEnLista,
  type EstadoAsistencia,
  type FilaGrupo,
  type FilaPase,
} from './_piezas/pase-de-lista';
import {
  LIMITE_ENTRADA_POR_OMISION,
  correrDias,
  diasDesdeHoy,
  duracion,
  esFinDeSemana,
  fechaEscolarDeHoy,
  fechaLarga,
  hhmmLegible,
  hora,
  minutosDeHhMm,
} from './_piezas/reloj';

/**
 * Asistencia — el pase de lista del plantel.
 *
 * ── Lo que había ──
 *
 * Un selector de fecha y una tarjeta por marcaje con una línea de texto:
 * nombre, sentido y hora. Con doscientos alumnos y veintitrés mil marcajes
 * sembrados eso es una lista infinita en la que no se puede ordenar, ni
 * comparar, ni filtrar. Y sobre todo: **no contestaba la única pregunta que
 * importa**. Un director no podía saber quién faltó en tercero B, porque la
 * API devuelve quién SÍ pasó y del ausente no hay tarjeta que enseñar.
 *
 * ── Lo que hace esta ──
 *
 * Cruza la matrícula con los marcajes del día y pinta **una fila por alumno**,
 * no por paso. El que no aparece en los marcajes es una falta, con dos
 * cuidados que están en `_piezas/pase-de-lista.ts`: los ocho alumnos dados de
 * baja no cuentan, y un grupo entero sin un solo paso se marca como lector
 * sospechoso antes que como veinte ausencias.
 *
 * ── Lo que esta pantalla NO sabe ──
 *
 * El retardo. `/asistencia` no devuelve la clasificación del paso aunque el
 * dominio del servidor sepa calcularla, así que se recalcula aquí contra una
 * hora límite editable y se etiqueta como cálculo de la vista en los tres
 * sitios donde aparece: el indicador, el pie de la tabla y el propio campo.
 */

const PINTA: Record<EstadoAsistencia, { estado: EstadoAcceso; texto: string }> = {
  FALTA: { estado: 'denegado', texto: 'Falta' },
  RETARDO: { estado: 'retardo', texto: 'Retardo' },
  SIN_ENTRADA: { estado: 'silencioso', texto: 'Sin hora de entrada' },
  PRESENTE: { estado: 'permitido', texto: 'Presente' },
};

/** Tandas de `proyectar`. 20 × 500 = diez mil pasos por pulsación. */
const MAX_TANDAS = 20;

/**
 * El paginador del DataGrid habla inglés de fábrica: «Rows per page», «1–25 of
 * 194». En una pantalla que un director enseña a la coordinadora, eso es
 * exactamente el vocabulario de programador que la oleada prohíbe.
 *
 * Va por `extra` porque `components/ui/tabla.tsx` es de F1-SISTEMA y no se
 * toca desde una pantalla. Su sitio natural es el envoltorio: cuando esto se
 * suba ahí, estas dos líneas se borran de aquí.
 */
const EN_ESPANOL = { localeText: esES.components.MuiDataGrid.defaultProps.localeText };

const numero = (n: number) => new Intl.NumberFormat('es-MX').format(n);

export function PantallaAsistencia() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const { filtros, fijar, limpiar, hayFiltros } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  /**
   * `POST /asistencia/proyectar` acepta ADMIN, DIRECTOR, DOCENTE y OPERADOR
   * (`escuela.controller.ts`). No hay capacidad para esto en `usePermisos` y
   * `components/ui/permisos.ts` es de F1-SISTEMA, así que se deriva aquí en
   * vez de tocar un archivo ajeno. Si alguien añade `puedeProyectarPasos`,
   * esta línea se borra.
   */
  const puedeProyectar =
    permisos.esSuperAdmin ||
    permisos.rol === 'ADMIN' ||
    permisos.rol === 'DIRECTOR' ||
    permisos.rol === 'DOCENTE' ||
    permisos.rol === 'OPERADOR';

  // ── Datos ────────────────────────────────────────────────────────────────
  // La matrícula y los grupos no cambian al mover la fecha: se piden una vez.
  // Los marcajes sí, y por eso llevan su propio estado de carga y de error:
  // que falle un día no debe borrar el padrón que ya está en pantalla.
  const [roster, setRoster] = React.useState<AlumnoEnLista[] | null>(null);
  const [bajas, setBajas] = React.useState(0);
  const [gruposApi, setGruposApi] = React.useState<GrupoConCiclo[] | null>(null);
  const [errorRoster, setErrorRoster] = React.useState<unknown>(null);

  const [marcajes, setMarcajes] = React.useState<MarcajeAsistencia[] | null>(null);
  const [errorMarcajes, setErrorMarcajes] = React.useState<unknown>(null);
  const [cargandoMarcajes, setCargandoMarcajes] = React.useState(true);

  const [proyectando, setProyectando] = React.useState(false);
  const [creados, setCreados] = React.useState(0);

  const cargarRoster = React.useCallback(async () => {
    if (!tenantId) return;
    setErrorRoster(null);
    try {
      if (permisos.esTutor) {
        // Al TUTOR la API le niega `/alumnos` (403) y le da sus hijos por el
        // portal de familia. Sin esto, un papá vería la pantalla sin faltas:
        // solo los pasos, que es justo lo que había antes.
        const hijos = await asistenciaEscolar.hijosDelTutor(tenantId);
        setRoster(
          hijos.map((h) => ({
            id: h.id,
            nombre: h.persona.nombre,
            activo: h.activo,
            nivel: h.nivel,
            grupoId: h.grupo?.id ?? null,
            grupo: h.grupo?.nombre ?? SIN_GRUPO,
          })),
        );
        setBajas(hijos.filter((h) => !h.activo).length);
      } else {
        const alumnos = await asistenciaEscolar.alumnos(tenantId);
        setRoster(
          alumnos.map((a) => ({
            id: a.id,
            nombre: a.persona.nombre,
            activo: a.activo,
            nivel: a.nivel,
            grupoId: a.grupo?.id ?? null,
            grupo: a.grupo?.nombre ?? SIN_GRUPO,
          })),
        );
        setBajas(alumnos.filter((a) => !a.activo).length);
      }
    } catch (e) {
      setRoster(null);
      setErrorRoster(e);
    }
  }, [tenantId, permisos.esTutor]);

  const cargarGrupos = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      setGruposApi(await asistenciaEscolar.grupos(tenantId));
    } catch (e) {
      // `/grupos` cuelga de AulaController, que no incluye OPERADOR. Un 403
      // aquí no es un fallo de la pantalla: el desplegable se arma con los
      // grupos que aparecen en la matrícula y nadie se entera.
      if (!esProhibido(e)) console.warn('No se pudieron leer los grupos:', e);
      setGruposApi(null);
    }
  }, [tenantId]);

  const cargarMarcajes = React.useCallback(async () => {
    if (!tenantId) return;
    setCargandoMarcajes(true);
    setErrorMarcajes(null);
    try {
      setMarcajes(await asistenciaEscolar.delDia(tenantId, filtros.fecha));
    } catch (e) {
      setMarcajes(null);
      setErrorMarcajes(e);
    } finally {
      setCargandoMarcajes(false);
    }
  }, [tenantId, filtros.fecha]);

  React.useEffect(() => {
    void cargarRoster();
    void cargarGrupos();
  }, [cargarRoster, cargarGrupos]);

  React.useEffect(() => {
    void cargarMarcajes();
  }, [cargarMarcajes]);

  // ── Cálculo ──────────────────────────────────────────────────────────────
  const limiteMin = React.useMemo(() => minutosDeHhMm(filtros.limite), [filtros.limite]);

  const pase = React.useMemo(
    () => (roster && marcajes ? construirPase(roster, marcajes, limiteMin) : []),
    [roster, marcajes, limiteMin],
  );

  const grupos = React.useMemo(() => porGrupo(pase), [pase]);

  /** El desplegable: los grupos del ciclo si la API los dio, si no los del pase. */
  const opcionesGrupo = React.useMemo(() => {
    if (gruposApi?.length) {
      return gruposApi
        .map((g) => ({ id: g.id, nombre: g.nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    }
    return grupos.map((g) => ({ id: g.id, nombre: g.grupo }));
  }, [gruposApi, grupos]);

  /** El pase reducido al grupo elegido. Es el alcance de los indicadores. */
  const enAlcance = React.useMemo(
    () => (filtros.grupoId ? pase.filter((f) => (f.grupoId ?? SIN_GRUPO) === filtros.grupoId) : pase),
    [pase, filtros.grupoId],
  );

  const totales = React.useMemo(
    // Las bajas solo se enseñan cuando se mira el plantel entero: dentro de
    // un grupo el número sería el del colegio y confundiría.
    () => totalizar(enAlcance, filtros.grupoId ? 0 : bajas),
    [enAlcance, bajas, filtros.grupoId],
  );

  const mudos = React.useMemo(() => gruposMudos(grupos, totalizar(pase, 0)), [grupos, pase]);

  /** Y encima, el filtro de estado y el buscador. */
  const filas = React.useMemo(() => {
    const texto = filtros.busqueda.trim().toLocaleLowerCase('es');
    return enAlcance.filter((f) => {
      if (texto && !f.alumno.toLocaleLowerCase('es').includes(texto)) return false;
      switch (filtros.estado) {
        case 'faltas':
          return f.estado === 'FALTA';
        case 'retardos':
          return f.estado === 'RETARDO';
        case 'presentes':
          return f.estado !== 'FALTA';
        case 'sin-salida':
          return f.estado !== 'FALTA' && f.salidaIso === null;
        default:
          return true;
      }
    });
  }, [enAlcance, filtros.estado, filtros.busqueda]);

  /** Cómo se llama lo que esta persona tiene delante. Al tutor no le enseñamos
   *  el plantel: le enseñamos a sus hijos, y decirle «todo el plantel» encima
   *  de dos filas es sencillamente falso. */
  const ambito = permisos.esTutor ? 'Tus hijos' : 'Todo el plantel';

  const nombreGrupo = filtros.grupoId
    ? (opcionesGrupo.find((g) => g.id === filtros.grupoId)?.nombre ?? 'ese grupo')
    : null;
  const alcance = nombreGrupo ? ` en ${nombreGrupo}` : '';

  const activos = roster?.filter((a) => a.activo).length ?? 0;
  const esHoy = filtros.fecha === fechaEscolarDeHoy();
  const dias = diasDesdeHoy(filtros.fecha);
  const finDeSemana = esFinDeSemana(filtros.fecha);
  const cargando = cargandoMarcajes || roster === null;
  const sinDatos = !cargando && (marcajes?.length ?? 0) === 0;

  // ── Acciones ─────────────────────────────────────────────────────────────
  async function proyectar() {
    if (!tenantId) return;
    setProyectando(true);
    setCreados(0);
    try {
      // La API procesa 500 eventos por llamada (`take: 500`). El botón
      // anterior llamaba una vez y decía «Eventos proyectados» aunque
      // quedaran diez mil sin procesar. Aquí se repite hasta agotar, se
      // enseña el avance, y si topa el límite se dice que quedan más.
      let total = 0;
      let tandas = 0;
      let ultima = 0;
      do {
        const r = await asistenciaEscolar.proyectar(tenantId);
        ultima = r.creados;
        total += ultima;
        tandas++;
        setCreados(total);
      } while (ultima > 0 && tandas < MAX_TANDAS);

      if (total === 0) {
        aviso.info('No había pasos pendientes: la asistencia ya estaba al día.');
      } else if (ultima > 0) {
        aviso.aviso(
          `Se registraron ${numero(total)} pasos en ${tandas} tandas y todavía quedan más. ` +
            'Vuelve a pulsar para seguir.',
        );
      } else {
        aviso.exito(
          `Se registraron ${numero(total)} pasos como asistencia` +
            (tandas > 1 ? ` en ${tandas} tandas.` : '.'),
        );
      }
      await cargarMarcajes();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setProyectando(false);
    }
  }

  async function copiarEnlace() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      aviso.exito('Enlace copiado. Lleva la fecha y el filtro puestos.');
    } catch {
      // Sin permiso de portapapeles (http sin TLS, o el navegador lo bloquea)
      // no hay nada que romper: la dirección está en la barra.
      aviso.info('Copia la dirección de la barra: ya lleva la fecha y el filtro.');
    }
  }

  // ── Columnas ─────────────────────────────────────────────────────────────
  const columnasAlumno: GridColDef<FilaPase>[] = [
    {
      field: 'alumno',
      headerName: 'Alumno',
      flex: 1,
      minWidth: 210,
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.alumno} tamano={28} />
          <Typography variant="body2" noWrap title={p.row.alumno}>
            {p.row.alumno}
          </Typography>
        </Stack>
      ),
    },
    { field: 'grupo', headerName: 'Grupo', width: 150 },
    {
      field: 'ordenEstado',
      headerName: 'Estado',
      width: 170,
      align: 'left',
      headerAlign: 'left',
      // Se ordena por gravedad, no por alfabeto: al pulsar la cabecera lo que
      // sube son las faltas, que es lo que se venía a buscar.
      renderCell: (p) => (
        <EtiquetaAcceso estado={PINTA[p.row.estado].estado} texto={PINTA[p.row.estado].texto} />
      ),
    },
    {
      field: 'entradaIso',
      headerName: 'Entrada',
      width: 110,
      renderCell: (p) => (
        <span className="ae-cifras">{p.row.entradaIso ? hora(p.row.entradaIso) : '—'}</span>
      ),
    },
    {
      field: 'salidaIso',
      headerName: 'Salida',
      width: 110,
      renderCell: (p) => (
        <span className="ae-cifras">{p.row.salidaIso ? hora(p.row.salidaIso) : '—'}</span>
      ),
    },
    {
      field: 'minutosDentro',
      headerName: 'En el plantel',
      width: 130,
      type: 'number',
      align: 'left',
      headerAlign: 'left',
      renderCell: (p) => (
        <span className="ae-cifras">
          {p.row.minutosDentro === null ? '—' : duracion(p.row.minutosDentro)}
        </span>
      ),
    },
  ];

  const columnasGrupo: GridColDef<FilaGrupo>[] = [
    { field: 'grupo', headerName: 'Grupo', flex: 1, minWidth: 160 },
    {
      field: 'nivel',
      headerName: 'Nivel',
      width: 130,
      renderCell: (p) => nivelLegible(p.row.nivel),
    },
    { field: 'esperados', headerName: 'Activos', width: 90, type: 'number' },
    {
      field: 'faltas',
      headerName: 'Faltas',
      width: 100,
      type: 'number',
      renderCell: (p) => (
        <span
          className="ae-cifras"
          style={{
            color: p.row.faltas > 0 ? 'var(--ae-acceso-denegado)' : undefined,
            fontWeight: p.row.faltas > 0 ? 700 : undefined,
          }}
        >
          {p.row.faltas}
        </span>
      ),
    },
    {
      field: 'retardos',
      headerName: 'Retardos',
      width: 110,
      type: 'number',
      renderCell: (p) => <span className="ae-cifras">{p.row.retardos}</span>,
    },
    {
      field: 'porcentaje',
      headerName: 'Asistencia',
      width: 120,
      type: 'number',
      align: 'left',
      headerAlign: 'left',
      renderCell: (p) => <span className="ae-cifras">{porcentaje(p.row.porcentaje)}</span>,
    },
  ];

  // ── Pintura ──────────────────────────────────────────────────────────────
  const tonoAsistencia =
    totales.porcentaje === null
      ? 'neutro'
      : totales.porcentaje >= 95
        ? 'exito'
        : totales.porcentaje >= 85
          ? 'aviso'
          : 'peligro';

  return (
    <Pagina
      titulo="Asistencia"
      descripcion={
        <>
          Pase de lista de {fechaLarga(filtros.fecha)}. Una fila por alumno: quien no cruzó el
          torniquete aparece como falta.{' '}
          {permisos.esTutor
            ? 'Solo se listan tus hijos vinculados.'
            : 'Los alumnos dados de baja quedan fuera del cálculo.'}
        </>
      }
      acciones={
        <>
          <Tooltip title="Copia la dirección de esta vista con la fecha y el grupo puestos">
            <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => void copiarEnlace()}>
              Copiar enlace
            </Button>
          </Tooltip>
          {puedeProyectar && (
            <Tooltip title="Convierte los pasos del torniquete en asistencia. Va en tandas de 500 y se repite hasta agotarlas.">
              <span>
                <Button
                  variant="contained"
                  startIcon={<SyncIcon />}
                  disabled={!tenantId || proyectando}
                  onClick={() => void proyectar()}
                >
                  {proyectando
                    ? `Registrando pasos… ${numero(creados)}`
                    : 'Registrar pasos pendientes'}
                </Button>
              </span>
            </Tooltip>
          )}
        </>
      }
    >
      {errorRoster != null && (
        <EstadoError error={errorRoster} onReintentar={() => void cargarRoster()} />
      )}
      {errorMarcajes != null && (
        <EstadoError error={errorMarcajes} onReintentar={() => void cargarMarcajes()} />
      )}

      {/* ── Filtros ─────────────────────────────────────────────────────── */}
      <Card component="search" aria-label="Filtros del pase de lista">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              // Tres columnas, no cuatro: el campo de fecha lleva dos flechas
              // pegadas y con cuatro columnas el «04/09/2026» se cortaba en
              // «04/09/20», que es justo el dato que hay que poder leer.
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(3, minmax(0, 1fr))',
              },
            }}
          >
            <Stack direction="row" spacing={0.5} alignItems="flex-start">
              <IconButton
                size="small"
                aria-label="Día anterior"
                sx={{ mt: 0.5 }}
                onClick={() => fijar({ fecha: correrDias(filtros.fecha, -1) })}
              >
                <ChevronLeftIcon />
              </IconButton>
              <TextField
                type="date"
                size="small"
                label="Fecha"
                fullWidth
                InputLabelProps={{ shrink: true }}
                value={filtros.fecha}
                onChange={(e) => fijar({ fecha: e.target.value })}
              />
              <IconButton
                size="small"
                aria-label="Día siguiente"
                sx={{ mt: 0.5 }}
                onClick={() => fijar({ fecha: correrDias(filtros.fecha, 1) })}
              >
                <ChevronRightIcon />
              </IconButton>
            </Stack>

            <TextField
              select
              size="small"
              label="Grupo"
              fullWidth
              // Sin esto MUI pinta el campo VACÍO cuando el valor es `''`, y un
              // filtro en blanco parece un filtro roto. Lo que hay puesto es
              // «Todos los grupos», y hay que poder leerlo.
              SelectProps={{ displayEmpty: true }}
              // Y con `displayEmpty` la etiqueta ya no sube sola: sin esto,
              // «Grupo» se queda encima de «Todos los grupos».
              InputLabelProps={{ shrink: true }}
              // El grupo puede venir de un enlace compartido y llegar antes que
              // la lista de grupos. Pintarlo entonces deja el desplegable con
              // un valor que no existe todavía; se enseña «todos» hasta que la
              // opción exista de verdad —el filtro sí está aplicado igual—.
              value={opcionesGrupo.some((g) => g.id === filtros.grupoId) ? filtros.grupoId : ''}
              onChange={(e) => fijar({ grupoId: e.target.value })}
            >
              <MenuItem value="">Todos los grupos</MenuItem>
              {opcionesGrupo.map((g) => (
                <MenuItem key={g.id} value={g.id}>
                  {g.nombre}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Mostrar"
              fullWidth
              value={filtros.estado}
              onChange={(e) => fijar({ estado: e.target.value })}
            >
              {ESTADOS.map((e) => (
                <MenuItem key={e.valor} value={e.valor}>
                  {e.etiqueta}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              size="small"
              label="Buscar alumno"
              fullWidth
              value={filtros.busqueda}
              onChange={(e) => fijar({ busqueda: e.target.value })}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
            />

            <TextField
              type="time"
              size="small"
              label="Hora límite de entrada"
              fullWidth
              InputLabelProps={{ shrink: true }}
              value={filtros.limite}
              onChange={(e) => fijar({ limite: e.target.value })}
              helperText="Cálculo de esta pantalla, no dato del sistema."
            />
          </Box>

          <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
            {!esHoy && (
              <Button size="small" onClick={() => fijar({ fecha: fechaEscolarDeHoy() })}>
                Volver a hoy
              </Button>
            )}
            {hayFiltros && (
              <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                Quitar filtros
              </Button>
            )}
            {!esHoy && (
              <Chip
                size="small"
                variant="outlined"
                label={
                  dias > 0
                    ? `Faltan ${dias} día${dias === 1 ? '' : 's'} para esa fecha`
                    : `Hace ${-dias} día${dias === -1 ? '' : 's'}`
                }
              />
            )}
          </Stack>
        </CardContent>
      </Card>

      {permisos.esTutor && (
        <Alert severity="info">
          Ves solo a tus hijos vinculados: el filtro lo hace el servidor, no esta pantalla.
        </Alert>
      )}

      {/* La matrícula es la de hoy; los marcajes son los del día consultado.
          Al mirar atrás el cruce es una aproximación y hay que decirlo. */}
      {!esHoy && !sinDatos && !cargando && (
        <Alert severity="info">
          Las faltas de un día pasado se calculan contra la matrícula de hoy. Un alumno inscrito
          después de esa fecha no aparece, y uno dado de baja desde entonces tampoco.
        </Alert>
      )}

      {mudos.length > 0 && (
        <Alert severity="warning">
          <AlertTitle>Puede ser un lector caído, no una ausencia</AlertTitle>
          {mudos.map((g) => g.grupo).join(', ')}{' '}
          {mudos.length === 1 ? 'no registró' : 'no registraron'} ni un solo paso mientras el resto
          del plantel sí. Antes de contarlo como{' '}
          {numero(mudos.reduce((n, g) => n + g.esperados, 0))} faltas, revisa que su torniquete esté
          reportando.
        </Alert>
      )}

      {/* ── Vacío honesto ───────────────────────────────────────────────── */}
      {sinDatos ? (
        <EstadoVacio
          icono={<EventBusyIcon />}
          titulo={
            finDeSemana
              ? `${fechaLarga(filtros.fecha)}: el plantel no abre`
              : dias > 0
                ? 'Esa fecha todavía no llega'
                : `Ni un solo paso el ${fechaLarga(filtros.fecha)}`
          }
          descripcion={
            finDeSemana
              ? 'Es fin de semana. No hay pase de lista que hacer y no se cuenta a nadie como falta.'
              : dias > 0
                ? 'Elige un día que ya haya pasado, o el de hoy.'
                : permisos.esTutor
                  ? 'Ninguno de tus hijos registró un paso ese día. Puede ser que faltaran, o que el torniquete no reportara: desde aquí no se distingue, así que no se afirma ninguna de las dos.'
                  : `Con ${numero(activos)} alumnos activos y cero marcajes, lo más probable es que el torniquete no reportara, no que faltara el colegio entero. Por eso esta pantalla no pinta ${numero(activos)} faltas: no tiene con qué demostrarlas.`
          }
          accion={
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button variant="outlined" onClick={() => fijar({ fecha: correrDias(filtros.fecha, -1) })}>
                Ver el día anterior
              </Button>
              {puedeProyectar && !finDeSemana && dias <= 0 && (
                <Button variant="contained" disabled={proyectando} onClick={() => void proyectar()}>
                  Registrar pasos pendientes
                </Button>
              )}
            </Stack>
          }
        />
      ) : (
        <>
          {/* ── Resumen ─────────────────────────────────────────── */}
          <Seccion
            titulo="Resumen del día"
            descripcion={
              nombreGrupo
                ? `${nombreGrupo}, ${fechaLarga(filtros.fecha)}.`
                : `${ambito}, ${fechaLarga(filtros.fecha)}.`
            }
          >
            <FilaKpis>
              {cargando ? (
                <KpisEsqueleto n={4} />
              ) : (
                <>
                  <Kpi
                    etiqueta="Presentes"
                    valor={numero(totales.presentes)}
                    ayuda={`de ${numero(totales.esperados)} alumnos activos${alcance}`}
                    tono="permitido"
                    icono={<HowToRegIcon />}
                    detalle="Cuenta a quien tiene al menos un paso registrado ese día, entrada o salida."
                  />
                  <Kpi
                    etiqueta="Faltas"
                    valor={numero(totales.faltas)}
                    ayuda={
                      totales.bajas > 0
                        ? `sin ningún paso · ${totales.bajas} bajas excluidas`
                        : 'sin ningún paso registrado'
                    }
                    tono="denegado"
                    icono={<PersonOffIcon />}
                    detalle="La API devuelve quién sí pasó; la falta es la ausencia de dato. Los alumnos dados de baja no se cuentan. Un lector caído se ve igual que una ausencia: si un grupo entero sale en cero, sospecha del torniquete."
                  />
                  <Kpi
                    etiqueta="Retardos"
                    valor={numero(totales.retardos)}
                    ayuda={`entradas después de las ${hhmmLegible(filtros.limite)}`}
                    tono="retardo"
                    icono={<ScheduleIcon />}
                    detalle="Lo calcula esta pantalla comparando la hora de entrada con la hora límite de arriba. El sistema no guarda el retardo: la jornada por nivel existe en el motor de acceso pero no viaja en la respuesta. Cambia la hora y el número cambia."
                  />
                  <Kpi
                    etiqueta="Asistencia"
                    valor={porcentaje(totales.porcentaje)}
                    ayuda={`${numero(totales.presentes)} de ${numero(totales.esperados)} activos${alcance}`}
                    tono={tonoAsistencia}
                    icono={<PercentIcon />}
                    detalle="Un retardo cuenta como asistencia: llegó tarde, pero llegó."
                  />
                </>
              )}
            </FilaKpis>
          </Seccion>

          {/* ── Salidas: lo que parece un fallo y no lo es ──────────────── */}
          {!cargando && totales.presentes > 0 && totales.conSalida < totales.presentes && (
            <Alert severity="info">
              {esHoy && totales.conSalida === 0
                ? 'Todavía no hay ninguna salida registrada. Los alumnos salen por la tarde; a esta hora la columna «Salida» está vacía a propósito.'
                : esHoy
                  ? `${numero(totales.conSalida)} de ${numero(totales.presentes)} salidas registradas. Preescolar sale antes que el resto, así que la columna se va llenando por grupos a lo largo de la tarde.`
                  : `${numero(totales.presentes - totales.conSalida)} alumnos entraron y no registran salida ese día. El torniquete de salida no siempre alcanza a todo el mundo; no quiere decir que se quedaran dentro.`}
            </Alert>
          )}

          {/* ── Por grupo ───────────────────────────────────────────────── */}
          {!permisos.esTutor && grupos.length > 1 && (
            <Seccion
              titulo="Por grupo"
              descripcion="Todo el plantel, sin filtrar. Pulsa un grupo para ver su lista alumno por alumno."
            >
              <Tabla
                filas={grupos}
                columnas={columnasGrupo}
                cargando={cargando}
                porPagina={25}
                etiqueta={`Asistencia por grupo del ${filtros.fecha}`}
                extra={EN_ESPANOL}
                onClicFila={(g) => fijar({ grupoId: g.id === filtros.grupoId ? '' : g.id })}
                vacio={{
                  titulo: 'Sin grupos que resumir',
                  descripcion: 'La matrícula no tiene ningún alumno con grupo asignado.',
                }}
              />
            </Seccion>
          )}

          {/* ── Alumno por alumno ───────────────────────────────────────── */}
          <Seccion
            titulo="Alumno por alumno"
            descripcion={
              filas.length === enAlcance.length
                ? `${numero(filas.length)} alumnos activos${alcance}.`
                : `${numero(filas.length)} de ${numero(enAlcance.length)} alumnos${alcance}, con los filtros puestos.`
            }
          >
            <Tabla
              filas={filas}
              columnas={columnasAlumno}
              cargando={cargando}
              porPagina={25}
              etiqueta={`Pase de lista del ${filtros.fecha}`}
              extra={EN_ESPANOL}
              vacio={{
                titulo: 'Ningún alumno coincide',
                descripcion:
                  'Los filtros de arriba dejan la lista vacía. Quítalos para ver el pase completo.',
                accion: hayFiltros ? <Button onClick={limpiar}>Quitar filtros</Button> : undefined,
              }}
            />
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              «Retardo» lo decide esta pantalla comparando la hora de entrada con las{' '}
              {hhmmLegible(filtros.limite)} de arriba. No está guardado en el expediente del
              alumno, y cambia si cambias la hora. «Sin hora de entrada» es que consta un paso pero
              no el de entrada:{' '}
              {filtros.limite === LIMITE_ENTRADA_POR_OMISION
                ? 'ni presente puntual ni falta, y así se dice.'
                : 'ni presente puntual ni falta.'}
            </Typography>
          </Seccion>
        </>
      )}
    </Pagina>
  );
}
