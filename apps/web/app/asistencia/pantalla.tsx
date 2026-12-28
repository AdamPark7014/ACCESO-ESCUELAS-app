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
import Link from 'next/link';
import type { MarcajeAsistencia } from '@escuela/dominio';

import {
  EstadoError,
  EstadoVacio,
  IrAlInicio,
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
import { asistenciaEscolar } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

import { ESTADOS, useFiltros } from './_piezas/filtros';
import {
  SIN_GRUPO,
  construirPase,
  gruposMudos,
  nivelLegible,
  nivelesDelPase,
  porGrupo,
  porcentaje,
  totalizar,
  type AlumnoEnLista,
  type EstadoAsistencia,
  type FilaGrupo,
  type FilaPase,
} from './_piezas/entradas-del-dia';
import {
  limiteLegible,
  mismaHoraEnTodos,
  nivelesSinConfigurar,
  nombreDeNivel,
  useJornada,
} from '../../lib/jornada';
import {
  correrDias,
  diasDesdeHoy,
  duracion,
  esFinDeSemana,
  fechaEscolarDeHoy,
  fechaLarga,
  hora,
} from '../../lib/reloj';

/**
 * Entradas — quién entró hoy al plantel y quién no.
 *
 * Es una consulta: lo que el torniquete registró, cruzado con la matrícula. No se
 * pasa lista a mano ni se corrige un paso desde aquí; si un alumno no aparece, la
 * respuesta está en el lector o en la familia, y para eso están Caseta e Inasistencia.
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
 * cuidados que están en `_piezas/entradas-del-dia.ts`: los ocho alumnos dados de
 * baja no cuentan, y un grupo entero sin un solo paso se marca como lector
 * sospechoso antes que como veinte ausencias.
 *
 * ── El retardo ya no se inventa aquí (W1-JORNADA) ──
 *
 * Esta pantalla tenía un campo «Hora límite de entrada», comparaba horas en el
 * navegador y lo confesaba en tres sitios: el indicador de retardos, el pie de
 * la tabla y el propio campo, que decía «cálculo de esta pantalla, no dato del
 * sistema». Era honesto y ya es falso, así que se ha ido con el cálculo:
 *
 * - `/asistencia` **devuelve `clasificacion` en cada marcaje**, emitida por el
 *   motor de acceso contra la jornada del NIVEL del alumno.
 * - `GET /jornada` publica esa jornada, y de ahí sale la hora que se escribe
 *   en pantalla — la del nivel que se está mirando, no una para todos.
 * - Lo que antes se editaba aquí, sin consecuencias, se edita en
 *   `/asistencia/jornada`, donde sí las tiene.
 *
 * Queda una cosa que esta pantalla sigue sin poder afirmar, y ahora se dice
 * con nombre propio en vez de disimularse: un marcaje con `clasificacion:
 * null` **no es un alumno puntual**, es un paso que nunca vio el motor. Sale
 * como «Sin clasificar», se cuenta aparte, y mientras haya uno el número de
 * retardos del día es un mínimo y no un total.
 */

/**
 * El semáforo, por estado. Los tres desconocidos van en gris «silencioso» y no
 * en verde: el gris es justamente el color de «el sistema no lo sabe», y
 * pintar de verde un paso sin veredicto sería volver a afirmar puntualidad sin
 * haberla calculado.
 */
const PINTA: Record<EstadoAsistencia, { estado: EstadoAcceso; texto: string }> = {
  FALTA: { estado: 'denegado', texto: 'Sin registro' },
  RETARDO: { estado: 'retardo', texto: 'Entró tarde' },
  DESCARTADO: { estado: 'silencioso', texto: 'Paso descartado' },
  SIN_CLASIFICAR: { estado: 'silencioso', texto: 'Sin clasificar' },
  MARCADO_A_MANO: { estado: 'permitido', texto: 'Entrada a mano' },
  SIN_ENTRADA: { estado: 'silencioso', texto: 'Sin hora de entrada' },
  PRESENTE: { estado: 'permitido', texto: 'Entró' },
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
  const { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  // `POST /asistencia/proyectar` acepta ADMIN, DIRECTOR y OPERADOR (no DOCENTE).
  // La capacidad ya vive en `components/ui/permisos.ts`; aquí solo se lee.
  const puedeProyectar = permisos.puedeProyectarPasos;

  // ── Datos ────────────────────────────────────────────────────────────────
  // La matrícula y los grupos no cambian al mover la fecha: se piden una vez.
  // Los marcajes sí, y por eso llevan su propio estado de carga y de error:
  // que falle un día no debe borrar el padrón que ya está en pantalla.
  const [roster, setRoster] = React.useState<AlumnoEnLista[] | null>(null);
  const [bajas, setBajas] = React.useState(0);
  const [errorRoster, setErrorRoster] = React.useState<unknown>(null);

  const [marcajes, setMarcajes] = React.useState<MarcajeAsistencia[] | null>(null);
  const [errorMarcajes, setErrorMarcajes] = React.useState<unknown>(null);
  const [cargandoMarcajes, setCargandoMarcajes] = React.useState(true);

  const [proyectando, setProyectando] = React.useState(false);
  const [creados, setCreados] = React.useState(0);

  // Caja y recepción no ven las entradas: el servidor les contesta 403. Se les dice en pantalla y no se le pregunta.
  const puedeVer = permisos.puedeVerAsistencia;

  const cargarRoster = React.useCallback(async () => {
    if (!tenantId || !puedeVer) return;
    setErrorRoster(null);
    try {
      if (permisos.esTutor) {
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
        // Siempre la matrícula entera del alcance del usuario (un docente recibe solo sus grupos): el
        // desplegable de grupo filtra aquí, en pantalla, y así no pierde sus opciones al elegir una.
        const alumnos = await asistenciaEscolar.roster(tenantId);
        setRoster(
          alumnos.map((a) => ({
            id: a.id,
            nombre: a.persona.nombre,
            activo: a.activo,
            nivel: a.nivel,
            grupoId: a.grupo?.id ?? a.grupoId ?? null,
            grupo: a.grupo?.nombre ?? SIN_GRUPO,
          })),
        );
        setBajas(alumnos.filter((a) => !a.activo).length);
      }
    } catch (e) {
      setRoster(null);
      setErrorRoster(e);
    }
  }, [tenantId, permisos.esTutor, puedeVer]);

  const cargarMarcajes = React.useCallback(async () => {
    if (!tenantId || !puedeVer) return;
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
  }, [tenantId, filtros.fecha, puedeVer]);

  React.useEffect(() => {
    void cargarRoster();
  }, [cargarRoster]);

  React.useEffect(() => {
    void cargarMarcajes();
  }, [cargarMarcajes]);

  // La jornada del plantel: NO se usa para clasificar —eso ya viene hecho en
  // el marcaje— sino para poder escribir a qué hora cierra la entrada del
  // nivel que se está mirando, y avisar si son las horas de fábrica.
  const { porNivel, error: errorJornada } = useJornada(puedeVer ? tenantId : null);

  // ── Cálculo ──────────────────────────────────────────────────────────────
  const pase = React.useMemo(
    () => (roster && marcajes ? construirPase(roster, marcajes) : []),
    [roster, marcajes],
  );

  const grupos = React.useMemo(() => porGrupo(pase), [pase]);

  /**
   * Cuántas filas tendrán las dos tablas, para el esqueleto. La matrícula llega aparte de los marcajes y ya dice
   * cuántos alumnos activos y cuántos grupos hay: con eso la tabla ocupa su sitio mientras carga y no empuja lo de
   * abajo al llegar los datos (capataz, 11-12-2026).
   */
  const esperadas = React.useMemo(() => {
    if (!roster) return { alumnos: 25, grupos: 8 };
    const activos = roster.filter((a) => a.activo);
    return { alumnos: activos.length, grupos: new Set(activos.map((a) => a.grupoId ?? SIN_GRUPO)).size };
  }, [roster]);

  /** El desplegable: los grupos que tienen alumnos delante, en orden de nombre. */
  const opcionesGrupo = React.useMemo(
    () =>
      grupos
        .map((g) => ({ id: g.id, nombre: g.grupo }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [grupos],
  );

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

  /**
   * Qué niveles hay delante, y por tanto qué hora límite se puede escribir.
   *
   * Con un grupo elegido es uno solo y la frase es una hora. Con el plantel
   * entero son hasta cuatro horas distintas y `limiteLegible` las enumera en
   * vez de resumirlas: una sola hora para todo el colegio es precisamente la
   * mentira que esta pantalla dejó de contar.
   */
  const nivelesEnAlcance = React.useMemo(() => nivelesDelPase(enAlcance), [enAlcance]);
  const limiteTexto = limiteLegible(porNivel, nivelesEnAlcance);
  const unaSolaHora = mismaHoraEnTodos(porNivel, nivelesEnAlcance);
  const deFabrica = nivelesSinConfigurar(porNivel, nivelesEnAlcance);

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
        case 'sin-clasificar':
          return f.estado === 'SIN_CLASIFICAR';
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
        p.row.aMano && p.row.entradaIso ? (
          <span title={`Registrada a mano a las ${hora(p.row.entradaIso)}`}>A mano</span>
        ) : (
          <span className="ae-cifras">{p.row.entradaIso ? hora(p.row.entradaIso) : '—'}</span>
        )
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
      headerName: 'Sin registro',
      // El rótulo con su flecha de orden mide ~118 px: con 100 se cortaba con «…» (capataz, 11-12-2026).
      width: 130,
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
      headerName: 'Entraron tarde',
      width: 150,
      type: 'number',
      renderCell: (p) => <span className="ae-cifras">{p.row.retardos}</span>,
    },
    // Solo cuando hay algo que contar: una columna de ceros en todas las filas
    // roba ancho en 1280 px y no informa de nada.
    ...(totales.sinClasificar > 0
      ? [
          {
            field: 'sinClasificar',
            headerName: 'Sin clasificar',
            width: 130,
            type: 'number' as const,
            renderCell: (p) => <span className="ae-cifras">{p.row.sinClasificar}</span>,
          } satisfies GridColDef<FilaGrupo>,
        ]
      : []),
    {
      field: 'porcentaje',
      headerName: 'Con entrada',
      width: 120,
      type: 'number',
      align: 'left',
      headerAlign: 'left',
      renderCell: (p) => <span className="ae-cifras">{porcentaje(p.row.porcentaje)}</span>,
    },
  ];

  // ── Pintura ──────────────────────────────────────────────────────────────
  if (!puedeVer) return <IrAlInicio />;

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
      titulo="Entradas al plantel"
      descripcion={
        <>
          {permisos.esTutor
            ? `A qué hora entró y salió cada uno de tus hijos el ${fechaLarga(filtros.fecha)}.`
            : `Quién pasó el torniquete el ${fechaLarga(filtros.fecha)}. Quien no pasó aparece «Sin registro». Los alumnos dados de baja no se cuentan.`}
        </>
      }
      acciones={
        <>
          {/* Al tutor no se le ofrece: la jornada le llega ya escrita en el
              indicador y en el pie de la tabla, y la pantalla de configurarla
              no tiene nada que él pueda hacer. */}
          {!permisos.esTutor && (
            <Tooltip describeChild title="La hora de entrada de cada nivel, y desde dónde se cambia">
              <Button
                component={Link}
                href="/asistencia/jornada"
                variant="outlined"
                startIcon={<ScheduleIcon />}
              >
                Jornada
              </Button>
            </Tooltip>
          )}
          {!permisos.esTutor && (
            <Tooltip describeChild title="Copia la dirección de esta vista con la fecha y el grupo puestos">
              <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => void copiarEnlace()}>
                Copiar enlace
              </Button>
            </Tooltip>
          )}
          {puedeProyectar && (
            <Tooltip describeChild title="Clasifica los pasos del torniquete (entrada a tiempo o después del cierre). Va en tandas de 500 y se repite hasta agotarlas.">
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
      <Card component="search" aria-label="Filtros de las entradas">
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
            <Stack direction="row" spacing={1} alignItems="flex-start">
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

            {/* La familia ve a sus dos o tres hijos: con el día le basta, no hay nada que filtrar. */}
            {!permisos.esTutor && (
              <>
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

                {/* Aquí había un quinto campo, «Hora límite de entrada», con el
                    pie «Cálculo de esta pantalla, no dato del sistema». Se fue con
                    el cálculo: el veredicto lo emite el motor por nivel y este
                    campo ya no movería ningún número. La hora se cambia en
                    Jornada, que es donde tiene efecto. */}
                <TextField
                  size="small"
                  label="Buscar alumno"
                  fullWidth
                  // Cuatro campos en tres columnas dejaban el buscador solo en el segundo renglón, a medias:
                  // ocupa el renglón entero (en dos columnas, cuatro campos ya cuadran).
                  sx={{ gridColumn: { lg: 'span 3' } }}
                  value={busquedaEnVivo}
                  onChange={(e) => escribirBusqueda(e.target.value)}
                  InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
                />
              </>
            )}
          </Box>

          {(!esHoy || hayFiltros) && (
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
          )}
        </CardContent>
      </Card>

      {/* La matrícula es la de hoy; los marcajes son los del día consultado.
          Al mirar atrás el cruce es una aproximación y hay que decirlo. */}
      {!esHoy && !sinDatos && !permisos.esTutor && (
        <Alert severity="info">
          Las faltas de un día pasado se calculan contra la matrícula de hoy. Un alumno inscrito
          después de esa fecha no aparece, y uno dado de baja desde entonces tampoco.
        </Alert>
      )}

      {/* La jornada es un adorno informativo aquí: si no llega, el pase de
          lista sigue siendo correcto porque el veredicto viaja en el marcaje.
          Por eso un aviso discreto y no `EstadoError`, que ocuparía la pantalla
          entera por no poder escribir una hora. */}
      {errorJornada != null && (
        <Alert severity="info">
          No se pudo leer el horario del plantel, así que no se muestra la hora límite de entrada. Los retardos de
          abajo están bien: se decidieron cuando pasó cada alumno.
        </Alert>
      )}

      {mudos.length > 0 && (
        <Alert severity="warning">
          <AlertTitle>Puede ser un lector caído</AlertTitle>
          {mudos.map((g) => g.grupo).join(', ')}{' '}
          {mudos.length === 1 ? 'no registró' : 'no registraron'} ni un solo paso mientras el resto
          del plantel sí. Antes de contar{' '}
          {numero(mudos.reduce((n, g) => n + g.esperados, 0))} alumnos sin registro de entrada, revisa que su torniquete esté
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
              ? 'Es fin de semana: no se esperan entradas.'
              : dias > 0
                ? 'Elige un día que ya haya pasado, o el de hoy.'
                : permisos.esTutor
                  ? 'Ninguno de tus hijos tiene un paso registrado ese día.'
                  : 'Aún no hay pasos registrados ese día. Revisa que los torniquetes estén en línea antes de llamar a las familias.'
          }
          accion={
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0, sm: 1 }} sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button variant="outlined" onClick={() => fijar({ fecha: correrDias(filtros.fecha, -1) })}>
                Ver el día anterior
              </Button>
              {puedeProyectar && !finDeSemana && dias <= 0 && (
                // Un solo botón primario por pantalla: el de la cabecera ya es «Registrar pasos
                // pendientes» y este hace lo mismo, así que aquí va como secundario.
                <Button variant="outlined" disabled={proyectando} onClick={() => void proyectar()}>
                  Registrar pasos pendientes
                </Button>
              )}
            </Stack>
          }
        />
      ) : (
        <>
          {/* ── Resumen ─────────────────────────────────────────── */}
          {!permisos.esTutor && (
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
                  <KpisEsqueleto n={4} conEnlace={false} />
                ) : (
                  <>
                    <Kpi
                      etiqueta="Entraron"
                      valor={numero(totales.presentes)}
                      ayuda={`de ${numero(totales.esperados)} alumnos activos${alcance}`}
                      tono="permitido"
                      icono={<HowToRegIcon />}
                      detalle={
                        'Cuenta a quien tiene un paso válido, de entrada o de salida: entró, aunque no siempre se sepa a qué hora.' +
                        (totales.descartados > 0
                          ? ` No cuenta ${totales.descartados} ${totales.descartados === 1 ? 'alumno cuyo único paso se descartó' : 'alumnos cuyos pasos se descartaron'} (lectura fallida o paso repetido). Búscalos en la tabla como «Paso descartado».`
                          : '')
                      }
                    />
                    <Kpi
                      etiqueta="Sin registro"
                      valor={numero(totales.faltas)}
                      ayuda={
                        totales.bajas > 0
                          ? `sin ningún paso · ${totales.bajas} bajas excluidas`
                          : 'sin ningún paso registrado'
                      }
                      tono={totales.faltas > 0 ? 'denegado' : 'neutro'}
                      icono={<PersonOffIcon />}
                      detalle="Alumnos activos sin ningún paso ese día. Un lector caído se ve igual que una ausencia: si un grupo entero sale sin registro, revisa el torniquete."
                    />
                    <Kpi
                      etiqueta="Entraron tarde"
                      valor={numero(totales.retardos)}
                      ayuda={
                        totales.sinClasificar > 0
                          ? `al menos — hay ${numero(totales.sinClasificar)} ${totales.sinClasificar === 1 ? 'entrada' : 'entradas'} sin clasificar`
                          : limiteTexto === null
                            ? 'según la hora límite de cada nivel'
                            : // Con varios niveles la enumeración son cuatro
                              // renglones y estira la tarjeta: aquí va la frase
                              // corta y la lista entera al detalle y al pie.
                              unaSolaHora
                              ? limiteTexto
                              : 'según la hora límite de cada nivel'
                      }
                      tono="retardo"
                      icono={<ScheduleIcon />}
                      detalle={
                        'Se decide al momento de pasar, con la hora límite del nivel del alumno.' +
                        (limiteTexto ? ` ${limiteTexto}` : '') +
                        (totales.sinClasificar > 0
                          ? ` Faltan ${totales.sinClasificar} entradas por clasificar, así que puede haber más. Se arregla reclasificando desde Jornada.`
                          : '')
                      }
                    />
                    <Kpi
                      etiqueta="Con entrada"
                      valor={porcentaje(totales.porcentaje)}
                      ayuda={`${numero(totales.presentes)} de ${numero(totales.esperados)} activos${alcance}`}
                      tono={tonoAsistencia}
                      icono={<PercentIcon />}
                      detalle={
                        'Entrar después del cierre cuenta como entrada.' +
                        (totales.descartados > 0
                          ? ` Un paso descartado no cuenta: son ${totales.descartados} de estos ${numero(totales.esperados)}, y de ellos no consta que entraran.`
                          : '')
                      }
                    />
                  </>
                )}
              </FilaKpis>
            </Seccion>
          )}

          {/* ── Por grupo ───────────────────────────────────────────────── */}
          {/* Mientras carga ya está su sitio con el esqueleto: si aparecía de golpe al llegar los datos empujaba «Alumno
              por alumno» hacia abajo (CLS 0.104, capataz 11-12-2026). */}
          {!permisos.esTutor && (cargando ? esperadas.grupos > 1 : grupos.length > 1) && (
            <Seccion
              titulo="Por grupo"
              descripcion="Todo el plantel, sin filtrar. Pulsa un grupo para ver su lista alumno por alumno."
            >
              <Tabla
                filas={grupos}
                columnas={columnasGrupo}
                filasEsperadas={esperadas.grupos}
                // Con datos de verdad estas columnas ya no caben en una tablet vertical: se van primero las que
                // se deducen del resto (nivel; «sin clasificar» solo existe si hay algo que contar).
                secundarias={['nivel', 'sinClasificar']}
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
          {/* Hasta tener la matrícula no se sabe cuántos grupos van arriba: pintada antes, esta sección se recorría. */}
          {(roster != null || !cargando || permisos.esTutor) && (
            <Seccion
              titulo={permisos.esTutor ? 'Tus hijos' : 'Alumno por alumno'}
              descripcion={
                permisos.esTutor
                  ? undefined
                  : filas.length === enAlcance.length
                  ? `${numero(filas.length)} alumnos activos${alcance}.`
                  : `${numero(filas.length)} de ${numero(enAlcance.length)} alumnos${alcance}, con los filtros puestos.`
              }
            >
              <Tabla
                filas={filas}
                columnas={columnasAlumno}
                filasEsperadas={esperadas.alumnos}
                // En 820 px las seis columnas pedían 880 px de 770: un scroll de lado que nadie pidió (capataz,
                // 11-12-2026). Se van primero el tiempo dentro, luego el grupo y al final la salida.
                secundarias={['minutosDentro', 'grupo', 'salidaIso']}
                cargando={cargando}
                porPagina={25}
                etiqueta={`Entradas del ${filtros.fecha}`}
                extra={EN_ESPANOL}
                vacio={{
                  titulo: 'Ningún alumno coincide',
                  descripcion:
                    'Los filtros de arriba dejan la lista vacía. Quítalos para ver el pase completo.',
                  accion: hayFiltros ? <Button onClick={limpiar}>Quitar filtros</Button> : undefined,
                }}
              />
              {/* Estos avisos dependen de los datos: arriba aparecían al terminar de cargar y empujaban toda la pantalla
                  (CLS 0.336 a 1180 px; capataz, 28-12-2026). El indicador «Entraron tarde» ya dice arriba que hay entradas
                  sin clasificar. */}
              {/* Lo que el sistema no sabe, dicho antes de que alguien lea el número
                  de retardos y lo dé por completo. */}
              {!cargando && totales.sinClasificar > 0 && (
                <Alert severity="warning">
                  <AlertTitle>Hay entradas sin clasificar</AlertTitle>
                  {numero(totales.sinClasificar)}{' '}
                  {totales.sinClasificar === 1 ? 'alumno entró' : 'alumnos entraron'}, pero no se sabe si a tiempo o
                  tarde.{' '}
                  {permisos.esTutor
                    ? 'La dirección del colegio puede aclararlo.'
                    : 'Puede haber más retardos de los que se cuentan aquí. Se resuelve reclasificando el día desde Jornada.'}
                </Alert>
              )}

              {/* Que el colegio nunca haya revisado su horario es un dato que cambia
                  cómo se lee un retardo: se dice, y solo de los niveles que hay
                  delante, no de los cuatro. */}
              {!cargando && deFabrica.length > 0 && !permisos.esTutor && (
                <Alert severity="info">
                  {deFabrica.length === 1
                    ? `La jornada de ${nombreDeNivel(deFabrica[0]!)} nunca se ha configurado: rigen las horas de fábrica.`
                    : `Estos niveles siguen con las horas de fábrica: ${deFabrica.map(nombreDeNivel).join(', ')}.`}{' '}
                  Los retardos se están decidiendo contra un horario que nadie del plantel ha revisado.{' '}
                  <Link href="/asistencia/jornada">Revisar la jornada</Link>.
                </Alert>
              )}
              {/* Las salidas van debajo de la tabla y no arriba: el aviso aparece cuando llegan los datos y, sobre las
                  tablas, empujaba todo 80 px (CLS 0.103 a 2560 px; capataz, 11-12-2026). */}
              {!cargando && totales.presentes > 0 && totales.conSalida < totales.presentes && (
                <Alert severity="info">
                  {esHoy && totales.conSalida === 0
                    ? 'Todavía no hay ninguna salida registrada. Los alumnos salen por la tarde; a esta hora la columna «Salida» está vacía a propósito.'
                    : esHoy
                      ? `${numero(totales.conSalida)} de ${numero(totales.presentes)} salidas registradas. Preescolar sale antes que el resto, así que la columna se va llenando por grupos a lo largo de la tarde.`
                      : `${numero(totales.presentes - totales.conSalida)} alumnos entraron y no registran salida ese día. El torniquete de salida no siempre alcanza a todo el mundo; no quiere decir que se quedaran dentro.`}
                </Alert>
              )}
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                El retardo se decide al momento de pasar, con la hora de entrada del nivel del alumno.{' '}
                {/* Sin punto final añadido: la frase termina en «a.m.» o «p.m.» y el punto ya está
                    puesto. Añadir otro deja «7:15 a.m..» en pantalla. */}
                {limiteTexto ? `${limiteTexto.charAt(0).toLocaleUpperCase('es')}${limiteTexto.slice(1)} ` : ''}
                {permisos.esTutor
                  ? ''
                  : 'En gris va lo que no se sabe con certeza: «Sin clasificar» es una entrada sin hora límite con qué compararla, «Paso descartado» es una lectura fallida o repetida que no cuenta, y «Sin hora de entrada» es que salió, pero no quedó registrada su llegada.'}
              </Typography>
            </Seccion>
          )}
        </>
      )}
    </Pagina>
  );
}
