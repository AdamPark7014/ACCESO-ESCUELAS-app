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
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import GradingIcon from '@mui/icons-material/Grading';
import LockIcon from '@mui/icons-material/LockOutlined';
import PrintIcon from '@mui/icons-material/Print';
import PublishIcon from '@mui/icons-material/Publish';
import SearchIcon from '@mui/icons-material/Search';
import type {
  AlumnoListado,
  BoletaConSnapshot,
  CalificacionConCurso,
  CicloEscolar,
  CursoConTareas,
  HijoPortalFamilia,
  MarcaColegio,
} from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  KpisEsqueleto,
  Pagina,
  Seccion,
  Tabla,
  useAviso,
  useConfirmar,
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  CALIFICACION_APROBATORIA,
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
  asistenciaEscolar,
  aulaEscolar,
  boletasEscolares,
  docentesEscolares,
  gobiernoPadron,
  guardarCalificaciones,
  idsDeMisCursos,
  listasPaginadas,
  misCursos,
  portalFamilia,
  type AlcanceDocente,
} from '../../lib/api';
import { numero } from '../../lib/formato';

import {
  comoCalificacion,
  entradasDe,
  esAprobatoria,
  leerCalificacion,
  periodoLegible,
  periodosDe,
  promedioDe,
} from './_piezas/escala';
import { BoletaDelAlumnoVisual } from './_piezas/boleta-alumno';
import { presentacionDelAlumno, type BoletaDelAlumno } from './_piezas/boleta-alumno-logica';
import { EstilosDeImpresion, HojaDeBoleta, nivelLegible } from './_piezas/impresion';

/**
 * Boletas y captura de calificaciones.
 *
 * ── Los tres agujeros de la pantalla anterior ──
 *
 * 1. **Se capturaba una calificación por envío.** Un alumno, un curso, un
 *    periodo, un botón «Guardar». Un grupo de treinta eran treinta envíos con
 *    tres desplegables que había que volver a acertar cada vez. Ahora la
 *    unidad de trabajo es la real: el grupo entero de un curso en una tabla
 *    editable, y un solo «Guardar» que manda lo que cambió.
 *
 * 2. **Pedía el «ID ciclo escolar» a mano.** Un campo de texto libre donde
 *    había que teclear `cmtndnbgh000436gb84g3a3wl` para publicar. Si te
 *    equivocabas en un carácter, 404. Ahora es un desplegable de los ciclos
 *    del plantel.
 *
 * 3. **No se podía imprimir.** Ver `_piezas/impresion.tsx`: una boleta que no
 *    sale en papel no es una boleta.
 *
 * ── Y un cuarto que no se veía ──
 *
 * La escala. El formulario pedía la calificación con `min: 0, max: 10` y
 * proponía `8`; las mil quinientas calificaciones del colegio van de 55 a 100.
 * El rango vive ahora en `lib/api.ts` y se valida antes de mandar nada.
 */

const AVISO_SEP = 'No afirma certificación ni formato oficial SEP.';

/** Una fila de la tabla de captura, ya resuelta contra lo que hay guardado. */
interface FilaCaptura {
  id: string;
  nombre: string;
  /** Lo que hay en el servidor ahora mismo, como texto. `''` si no hay nada. */
  base: { valor: string; comentario: string };
  actual: { valor: string; comentario: string };
  cambiada: boolean;
  /** Motivo por el que esta fila no se puede mandar. */
  error: string | null;
  valor: number | null;
}

/** Una fila de la lista de boletas. */
interface FilaBoleta {
  id: string;
  alumno: string;
  grupo: string;
  periodo: string;
  materias: number;
  promedio: number | null;
  publicada: boolean;
  boleta: BoletaConSnapshot;
}

export default function PantallaBoletas() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;
  // En el teléfono la captura de notas es una lista de fichas, no una tabla de tres columnas apretadas.
  // Con el dedo (teléfono Y tablet) la captura es una lista de fichas, no una tabla: cada campo mide 44 px al tacto y una fila de tabla con un
  // campo de 44 no baja de 53 (capataz `canon-filas`, 62 px). Con ratón, la tabla, de filas de 41 px.
  const esTelefono = useMediaQuery('(max-width: 599.95px), (pointer: coarse)', { noSsr: true });

  // ── Datos ────────────────────────────────────────────────────────────────
  const [marca, setMarca] = React.useState<MarcaColegio | null>(null);
  const [boletas, setBoletas] = React.useState<BoletaConSnapshot[] | null>(null);
  const [errorBoletas, setErrorBoletas] = React.useState<unknown>(null);
  const [alumnos, setAlumnos] = React.useState<AlumnoListado[] | null>(null);
  const [gruposLista, setGruposLista] = React.useState<
    Array<{ id: string; nombre: string; nivel: string }>
  >([]);
  const [grupoDeRoster, setGrupoDeRoster] = React.useState<Record<string, string>>({});
  // Para saber cuándo ya llegó lo que decide la forma de la captura (la lista de grupos y los alumnos del grupo elegido).
  const [gruposListos, setGruposListos] = React.useState(false);
  const [alumnosGrupoListo, setAlumnosGrupoListo] = React.useState(false);
  const [hijos, setHijos] = React.useState<HijoPortalFamilia[] | null>(null);
  const [cursos, setCursos] = React.useState<CursoConTareas[] | null>(null);
  const [ciclos, setCiclos] = React.useState<CicloEscolar[] | null>(null);
  /** Qué materias da quien captura, según `DocenteCurso`. `null` = todavía no se sabe. */
  const [alcance, setAlcance] = React.useState<AlcanceDocente | null>(null);
  const [alcanceResuelto, setAlcanceResuelto] = React.useState(false);

  /**
   * Calificaciones ya guardadas, indexadas por alumno.
   *
   * `GET /alumnos/:id/calificaciones` es por alumno y no hay ruta por grupo, así
   * que abrir un grupo de veinte son veinte peticiones. Se piden una sola vez y
   * se quedan aquí: la respuesta trae TODOS los periodos y TODOS los cursos del
   * alumno, así que cambiar de materia o de trimestre ya no vuelve a pedir nada.
   */
  const [califs, setCalifs] = React.useState<Record<string, CalificacionConCurso[]>>({});
  const [cargandoCalifs, setCargandoCalifs] = React.useState(false);

  // ── Captura ──────────────────────────────────────────────────────────────
  const [grupoId, setGrupoId] = React.useState('');
  const [cursoId, setCursoId] = React.useState('');
  const [periodo, setPeriodo] = React.useState('');
  const [periodoNuevo, setPeriodoNuevo] = React.useState(false);
  const [edicion, setEdicion] = React.useState<Record<string, { valor: string; comentario: string }>>({});
  const [guardando, setGuardando] = React.useState(false);
  const [avance, setAvance] = React.useState(0);
  const [fallos, setFallos] = React.useState<Record<string, string>>({});
  const campos = React.useRef<Record<string, HTMLInputElement | null>>({});

  // ── Publicación ──────────────────────────────────────────────────────────
  const [cicloPub, setCicloPub] = React.useState('');
  const [periodoPub, setPeriodoPub] = React.useState('');
  const [publicando, setPublicando] = React.useState(false);

  // ── Lista y hoja ─────────────────────────────────────────────────────────
  const [filtroPeriodo, setFiltroPeriodo] = React.useState('');
  const [filtroEstado, setFiltroEstado] = React.useState<'todas' | 'publicadas' | 'borradores'>('todas');
  const [busqueda, setBusqueda] = React.useState('');
  const [abierta, setAbierta] = React.useState<BoletaConSnapshot | null>(null);

  const puedeCapturar = permisos.puedeCapturarCalificaciones;
  const puedePublicar = permisos.puedePublicarBoletas;
  const veBorradores = permisos.puedeVerBoletasNoPublicadas;
  /**
   * A-17 (05-12-2026): el alumno de prepa y de universidad abre SU boleta publicada. Como la familia, no pide el
   * padrón ni el roster (la API le contestaba 403 en `alumnos/resumen` y en `asistencia/roster`): lo único que
   * necesita sale en cada boleta, con su grupo.
   */
  const esAlumno = permisos.rol === 'ALUMNO';
  /** La lista es de una sola persona (o de una familia): sin «Buscar alumno» ni conteos del plantel. */
  const listaPropia = permisos.esTutor || esAlumno;

  // ── Carga inicial ────────────────────────────────────────────────────────
  const cargarBoletas = React.useCallback(async () => {
    if (!tenantId) return;
    setErrorBoletas(null);
    try {
      setBoletas(await boletasEscolares.boletas(tenantId));
    } catch (e) {
      setBoletas([]);
      setErrorBoletas(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargarBoletas();
  }, [cargarBoletas]);

  // A-01 — «Boleta de Ana disponible» llega con `?boleta=<id>` y abre esa boleta, no la lista.
  // Una sola vez, en cuanto llegan las boletas; `location` y no `useSearchParams` para no pedir <Suspense>.
  const abrioDeLaUrl = React.useRef(false);
  // La boleta que pide la liga del aviso, para la versión visual del alumno chico (que no abre «modo hoja»).
  const [boletaDeLaUrl] = React.useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('boleta'),
  );
  React.useEffect(() => {
    if (abrioDeLaUrl.current || boletas === null) return;
    abrioDeLaUrl.current = true;
    const id = new URLSearchParams(window.location.search).get('boleta');
    const deLaUrl = id ? boletas.find((b) => b.id === id) : undefined;
    if (deLaUrl) setAbierta(deLaUrl);
  }, [boletas]);

  React.useEffect(() => {
    if (!tenantId) return;
    // La marca es para el membrete de la hoja impresa. Que falle no puede
    // impedir ver las boletas: la hoja saldría sin escudo y ya.
    boletasEscolares
      .marca(tenantId)
      .then(setMarca)
      .catch(() => setMarca(null));
  }, [tenantId]);

  React.useEffect(() => {
    if (!tenantId) return;
    if (permisos.esTutor) {
      // Al TUTOR `/alumnos` le contesta 403; sus hijos salen del portal de
      // familia. Solo se usan para poner el grupo en la boleta.
      portalFamilia
        .hijos(tenantId)
        .then(setHijos)
        .catch(() => setHijos([]));
      return;
    }
    // El alumno tampoco: su grupo viene en su boleta (`grupoDe`, abajo).
    if (esAlumno) return;
    // Grupos del plantel sin matrícula entera; el roster ligero arma el mapa
    // alumno→grupo para la lista de boletas.
    void gobiernoPadron
      .resumen(tenantId)
      .then((r) =>
        setGruposLista(
          r.gruposConAlumnos.map((g) => ({
            id: g.id,
            nombre: g.nombre,
            nivel: g.nivel ?? '',
          })),
        ),
      )
      .catch(() => setGruposLista([]))
      .finally(() => setGruposListos(true));
    void asistenciaEscolar
      .roster(tenantId)
      .then((lista) => {
        const m: Record<string, string> = {};
        for (const a of lista) if (a.grupo) m[a.id] = a.grupo.nombre;
        setGrupoDeRoster(m);
      })
      .catch(() => setGrupoDeRoster({}));
  }, [tenantId, permisos.esTutor, esAlumno]);

  // Captura: solo el grupo elegido (no el plantel).
  React.useEffect(() => {
    if (!tenantId || !grupoId || !puedeCapturar || permisos.esTutor) {
      setAlumnos([]);
      return;
    }
    setAlumnosGrupoListo(false);
    void listasPaginadas
      .alumnos(tenantId, { grupoId, activo: true, pagina: 1, porPagina: 500 })
      .then((r) => setAlumnos(r.lista as AlumnoListado[]))
      .catch(() => setAlumnos([]))
      .finally(() => setAlumnosGrupoListo(true));
  }, [tenantId, grupoId, puedeCapturar, permisos.esTutor]);

  React.useEffect(() => {
    // `/cursos` vive en AulaController, donde **no está OPERADOR**: pedirlo con
    // ese rol es un 403 seguro. Y sin captura tampoco hace falta.
    if (!tenantId || !puedeCapturar) return;
    aulaEscolar
      .cursos(tenantId)
      .then(setCursos)
      .catch(() => setCursos([]));
  }, [tenantId, puedeCapturar]);

  /**
   * Qué materias puede calificar quien mira.
   *
   * Mismos roles que la captura (ADMIN, DIRECTOR, DOCENTE), y **el TUTOR queda
   * fuera** igual que en `/cursos`. La respuesta es la misma pregunta que se
   * hace `calificaciones.service.ts` antes de aceptar o rechazar con un 403.
   */
  React.useEffect(() => {
    if (!tenantId || !puedeCapturar || permisos.esTutor) {
      setAlcanceResuelto(true);
      return;
    }
    let cancelado = false;
    setAlcanceResuelto(false);
    docentesEscolares
      .misCursos(tenantId)
      .then((a) => {
        if (!cancelado) setAlcance(a);
      })
      .catch(() => {
        if (!cancelado) setAlcance(null);
      })
      .finally(() => {
        if (!cancelado) setAlcanceResuelto(true);
      });
    return () => {
      cancelado = true;
    };
  }, [tenantId, puedeCapturar, permisos.esTutor]);

  React.useEffect(() => {
    if (!tenantId || !puedePublicar) return;
    boletasEscolares
      .ciclos(tenantId)
      .then((c) => {
        setCiclos(c);
        setCicloPub((prev) => prev || c.find((x) => x.vigente)?.id || c[0]?.id || '');
      })
      .catch(() => setCiclos([]));
  }, [tenantId, puedePublicar]);

  // ── Derivados ────────────────────────────────────────────────────────────

  /**
   * Los grupos salen del resumen del padrón (no del GET /grupos del aula, que
   * rebota a OPERADOR, ni de la matrícula entera).
   */
  const grupos = React.useMemo(
    () => [...gruposLista].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')),
    [gruposLista],
  );

  /** Grupo de cada alumno, para la lista y para el membrete de la hoja. */
  const grupoDe = React.useMemo(() => {
    const m: Record<string, string> = { ...grupoDeRoster };
    for (const a of alumnos ?? []) if (a.grupo) m[a.id] = a.grupo.nombre;
    for (const h of hijos ?? []) if (h.grupo) m[h.id] = h.grupo.nombre;
    // La boleta del alumno trae su grupo (`alumno.grupo`): no hace falta pedir el roster del plantel.
    if (esAlumno) {
      for (const b of boletas ?? []) {
        const g = (b.alumno as { grupo?: { nombre: string } | null }).grupo;
        if (g) m[b.alumnoId] = g.nombre;
      }
    }
    return m;
  }, [alumnos, hijos, grupoDeRoster, boletas, esAlumno]);

  /** Las materias que doy, según `DocenteCurso`. Vacío también significa «aún no se sabe». */
  const mios = React.useMemo(() => idsDeMisCursos(alcance), [alcance]);

  /**
   * Los cursos que este usuario puede calificar en el grupo elegido.
   *
   * Dos recortes distintos y los dos hacen falta: el del grupo, porque un curso
   * de otro grupo no tiene a estos alumnos; y el del docente, porque
   * `calificaciones.service.ts` pregunta a `DocentesService.puedeConCurso()` y
   * devuelve 403 si el curso no es suyo hoy. Ofrecer un curso ajeno sería
   * ofrecer treinta rechazos.
   *
   * T0-DOCENTE-ALCANCE — el recorte del docente comparaba
   * `curso.docenteUsuarioId` con el id del usuario, que es lo que el servidor
   * dejó de hacer en S3-ACADEMICO. Con eso, un AUXILIAR o un co-titular veía
   * «No tienes ninguna materia asignada en este grupo» y no podía capturar nada
   * en su propia materia, aunque el servidor le hubiera aceptado la nota.
   *
   * Mientras el alcance no ha llegado no se recorta: la lista que ya tiene
   * delante viene recortada por el servidor para un DOCENTE, así que en la duda
   * es mejor ofrecer de más —y que el 403 mande, si lo hay— que borrarle la
   * pantalla a quien sí puede capturar. Dirección no pasa por aquí: ve el grupo
   * entero a propósito.
   */
  const cursosDelGrupo = React.useMemo(() => {
    const delGrupo = (cursos ?? []).filter((c) => c.grupoId === grupoId);
    const esDocentePuro = permisos.rol === 'DOCENTE' && !permisos.esSuperAdmin;
    if (esDocentePuro && alcanceResuelto && alcance != null) return misCursos(delGrupo, mios);
    return delGrupo;
  }, [cursos, grupoId, permisos.rol, permisos.esSuperAdmin, alcance, alcanceResuelto, mios]);

  const alumnosDelGrupo = React.useMemo(
    () => (alumnos ?? []).filter((a) => a.activo),
    [alumnos],
  );

  /** Los periodos que existen de verdad, sacados de las boletas y de lo capturado. */
  const periodos = React.useMemo(() => {
    const todos = [
      ...(boletas ?? []).map((b) => b.periodo),
      ...Object.values(califs).flatMap((cs) => cs.map((c) => c.periodo)),
    ];
    return periodosDe(todos.map((p) => ({ periodo: p })));
  }, [boletas, califs]);

  // Primer periodo disponible en cuanto se sabe cuáles hay.
  React.useEffect(() => {
    if (periodos.length === 0) return;
    setPeriodo((p) => p || periodos[0]!);
    setPeriodoPub((p) => p || periodos[0]!);
  }, [periodos]);

  // El primer grupo, para que la captura no arranque en blanco.
  React.useEffect(() => {
    if (grupos.length > 0) setGrupoId((g) => g || grupos[0]!.id);
  }, [grupos]);

  // Al cambiar de grupo, el curso de antes ya no vale.
  React.useEffect(() => {
    setCursoId((c) => (cursosDelGrupo.some((x) => x.id === c) ? c : (cursosDelGrupo[0]?.id ?? '')));
  }, [cursosDelGrupo]);

  // Cambiar de curso o de periodo descarta lo tecleado: son otras celdas.
  React.useEffect(() => {
    setEdicion({});
    setFallos({});
  }, [cursoId, periodo]);

  /**
   * Alumnos por los que ya se preguntó.
   *
   * Sin esto el efecto se muerde la cola: cada tanda hace `setCalifs`, `califs`
   * cambia, el efecto vuelve a correr y arranca otra vez con lo que quedaba.
   * Veinte alumnos acababan siendo bastante más de veinte peticiones. La marca
   * va en una `ref` y no en el estado porque no se pinta y no debe re-renderizar.
   */
  const pedidos = React.useRef<Set<string>>(new Set());

  /** Trae las calificaciones de los alumnos del grupo que todavía no estén. */
  React.useEffect(() => {
    if (!tenantId || !puedeCapturar) return;
    const faltan = alumnosDelGrupo.map((a) => a.id).filter((id) => !pedidos.current.has(id));
    if (faltan.length === 0) return;
    for (const id of faltan) pedidos.current.add(id);

    let cancelado = false;
    setCargandoCalifs(true);
    void (async () => {
      // En tandas de seis por el mismo techo de peticiones que respeta la
      // caseta: un grupo entero lanzado de golpe se come el presupuesto.
      for (let i = 0; i < faltan.length && !cancelado; i += 6) {
        const tanda = faltan.slice(i, i + 6);
        const hechas = await Promise.all(
          tanda.map(async (id) => {
            try {
              return [id, await boletasEscolares.calificaciones(tenantId, id)] as const;
            } catch {
              // Un alumno que rebota no debe dejar en blanco a los otros
              // diecinueve: se guarda vacío y su fila se captura desde cero.
              return [id, [] as CalificacionConCurso[]] as const;
            }
          }),
        );
        if (cancelado) return;
        setCalifs((prev) => {
          const s = { ...prev };
          for (const [id, lista] of hechas) s[id] = lista;
          return s;
        });
      }
      if (!cancelado) setCargandoCalifs(false);
    })();

    return () => {
      cancelado = true;
    };
  }, [tenantId, puedeCapturar, alumnosDelGrupo]);

  const filasCaptura = React.useMemo<FilaCaptura[]>(() => {
    if (!cursoId || !periodo) return [];
    return alumnosDelGrupo.map((a) => {
      const guardada = (califs[a.id] ?? []).find(
        (c) => c.cursoId === cursoId && c.periodo === periodo,
      );
      const base = {
        valor: guardada ? comoCalificacion(guardada.valor) : '',
        comentario: guardada?.comentario ?? '',
      };
      const actual = edicion[a.id] ?? base;
      const cambiada = actual.valor !== base.valor || actual.comentario !== base.comentario;

      let error: string | null = null;
      let valor: number | null = null;
      if (actual.valor.trim() === '') {
        // Borrar no es una operación que exista: `POST /calificaciones` es un
        // upsert y no hay DELETE. Dejar el campo vacío no quita nada, así que
        // hay que decirlo en vez de fingir que se guardó.
        if (base.valor !== '') error = 'No hay forma de borrar una calificación ya guardada.';
      } else {
        const leido = leerCalificacion(actual.valor);
        if ('error' in leido) error = leido.error;
        else valor = leido.valor;
      }

      return {
        id: a.id,
        nombre: a.persona.nombre,
        base,
        actual,
        cambiada,
        error: cambiada ? error : null,
        valor,
      };
    });
  }, [alumnosDelGrupo, califs, cursoId, periodo, edicion]);

  const pendientes = filasCaptura.filter((f) => f.cambiada);
  const listas = pendientes.filter((f) => f.error === null && f.valor !== null);
  const conError = pendientes.filter((f) => f.error !== null);

  // ── Lista de boletas ─────────────────────────────────────────────────────
  const filasBoletas = React.useMemo<FilaBoleta[]>(() => {
    const texto = busqueda.trim().toLowerCase();
    return (boletas ?? [])
      .filter((b) => (filtroPeriodo ? b.periodo === filtroPeriodo : true))
      .filter((b) =>
        filtroEstado === 'todas'
          ? true
          : filtroEstado === 'publicadas'
            ? b.publicada
            : !b.publicada,
      )
      .filter((b) => (texto ? b.alumno.persona.nombre.toLowerCase().includes(texto) : true))
      .map((b) => {
        const entradas = entradasDe(b);
        return {
          id: b.id,
          alumno: b.alumno.persona.nombre,
          grupo: grupoDe[b.alumnoId] ?? '—',
          periodo: b.periodo,
          materias: entradas.length,
          promedio: promedioDe(entradas),
          publicada: b.publicada,
          boleta: b,
        };
      });
  }, [boletas, filtroPeriodo, filtroEstado, busqueda, grupoDe]);

  const publicadas = (boletas ?? []).filter((b) => b.publicada).length;
  const borradores = (boletas ?? []).length - publicadas;

  const columnas = React.useMemo(
    () => columnasBoleta(veBorradores, setAbierta),
    [veBorradores],
  );

  // ── Acciones ─────────────────────────────────────────────────────────────
  async function guardarGrupo() {
    if (!tenantId || !cursoId || !periodo || listas.length === 0) return;
    setGuardando(true);
    setAvance(0);
    setFallos({});
    try {
      const resultados = await guardarCalificaciones(
        tenantId,
        periodo,
        cursoId,
        listas.map((f) => ({
          alumnoId: f.id,
          valor: f.valor!,
          comentario: f.actual.comentario.trim() || undefined,
        })),
        (hechas, total) => setAvance(Math.round((hechas / total) * 100)),
      );

      const malas = resultados.filter((r) => !r.ok);
      const buenas = resultados.length - malas.length;

      // Se recargan solo los alumnos que se guardaron bien: así la tabla queda
      // reflejando el servidor y no lo que creemos que pasó.
      const ids = resultados.filter((r) => r.ok).map((r) => r.alumnoId);
      for (let i = 0; i < ids.length; i += 6) {
        const tanda = ids.slice(i, i + 6);
        const frescas = await Promise.all(
          tanda.map(async (id) => {
            try {
              return [id, await boletasEscolares.calificaciones(tenantId, id)] as const;
            } catch {
              return [id, califs[id] ?? []] as const;
            }
          }),
        );
        setCalifs((prev) => {
          const s = { ...prev };
          for (const [id, lista] of frescas) s[id] = lista;
          return s;
        });
      }

      // Lo que se guardó deja de estar en edición; lo que falló se queda
      // escrito para poder reintentarlo sin volver a teclearlo.
      setEdicion((prev) => {
        const s = { ...prev };
        for (const r of resultados) if (r.ok) delete s[r.alumnoId];
        return s;
      });
      setFallos(Object.fromEntries(malas.map((m) => [m.alumnoId, m.error ?? 'Rechazada'])));

      if (malas.length === 0) {
        aviso.exito(
          `${buenas} ${buenas === 1 ? 'calificación guardada' : 'calificaciones guardadas'} en ${periodoLegible(periodo)}`,
        );
      } else {
        aviso.aviso(
          `Se guardaron ${buenas} de ${resultados.length}. Las ${malas.length} que faltan siguen escritas en la tabla con el motivo.`,
          'Guardado parcial',
        );
      }
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
      setAvance(0);
    }
  }

  async function publicar() {
    if (!tenantId || !cicloPub || !periodoPub.trim()) return;
    const ciclo = (ciclos ?? []).find((c) => c.id === cicloPub);
    const yaHay = (boletas ?? []).filter((b) => b.periodo === periodoPub && b.cicloId === cicloPub);
    const yaPublicadas = yaHay.filter((b) => b.publicada).length;

    const r = await confirmar({
      titulo: `¿Publicar las boletas de ${periodoLegible(periodoPub)}?`,
      descripcion: (
        <>
          Se congela una boleta por cada alumno con grupo en el ciclo{' '}
          <strong>{ciclo?.nombre ?? cicloPub}</strong> con las calificaciones que hay capturadas
          ahora mismo.{' '}
          {yaHay.length > 0
            ? `Ya existen ${yaHay.length} boletas de ese periodo (${yaPublicadas} publicadas): se vuelven a congelar con los valores de hoy.`
            : 'Todavía no hay ninguna boleta de ese periodo.'}
        </>
      ),
      advertencia:
        'En cuanto se publica, cada familia ve la boleta de su hijo en el portal. Lo que no esté capturado saldrá como una materia que falta.',
      textoConfirmar: 'Publicar',
    });
    if (!r.confirmado) return;

    setPublicando(true);
    try {
      const res = await boletasEscolares.publicar(tenantId, cicloPub, periodoPub.trim());
      aviso.exito(`Se publicaron ${numero(res.total)} boletas de ${periodoLegible(res.periodo)}`);
      await cargarBoletas();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setPublicando(false);
    }
  }

  /** Enter baja a la siguiente fila: capturar treinta notas es teclear y bajar. */
  /** Las tres piezas de una fila de captura: las comparten la tabla (tableta, escritorio) y la lista del teléfono. */
  function celdaAlumno(f: FilaCaptura, enLinea = false) {
    return (
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        <Iniciales nombre={f.nombre} tamano={28} />
        {/* En la tabla el nombre y «guardada: 81» van en un solo renglón (la fila mide 41 px, no 61); en la ficha, uno bajo otro. */}
        <Box sx={enLinea ? { minWidth: 0, display: 'flex', alignItems: 'baseline', columnGap: 1.5 } : { minWidth: 0 }}>
          <Typography variant="body2" noWrap title={f.nombre}>
            {f.nombre}
          </Typography>
          {f.base.valor !== '' && (
            <Typography variant="caption" noWrap={enLinea} sx={{ color: 'var(--ae-texto-tenue)', flexShrink: 0 }}>
              guardada: {f.base.valor}
            </Typography>
          )}
        </Box>
      </Stack>
    );
  }

  function campoCalificacion(f: FilaCaptura, i: number) {
    const fallo = fallos[f.id];
    return (
      <TextField
        size="small"
        inputRef={(el: HTMLInputElement | null) => {
          campos.current[f.id] = el;
        }}
        value={f.actual.valor}
        onChange={(e) =>
          setEdicion((s) => ({
            ...s,
            [f.id]: { ...f.actual, valor: e.target.value },
          }))
        }
        onKeyDown={(e) => alTeclear(e, i)}
        error={Boolean(f.error) || Boolean(fallo)}
        disabled={guardando}
        inputProps={{
          inputMode: 'decimal',
          'aria-label': `Calificación de ${f.nombre}`,
          style: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
        }}
        sx={{ width: 100 }}
      />
    );
  }

  function campoObservaciones(f: FilaCaptura) {
    const fallo = fallos[f.id];
    return (
      <>
        <TextField
          size="small"
          fullWidth
          placeholder="Opcional"
          value={f.actual.comentario}
          onChange={(e) =>
            setEdicion((s) => ({
              ...s,
              [f.id]: { ...f.actual, comentario: e.target.value },
            }))
          }
          disabled={guardando}
          inputProps={{ 'aria-label': `Observaciones de ${f.nombre}` }}
        />
        {(f.error || fallo) && (
          <Typography variant="caption" sx={{ color: 'var(--ae-peligro)', display: 'block', mt: 0.5 }}>
            {f.error ?? fallo}
          </Typography>
        )}
      </>
    );
  }

  function alTeclear(e: React.KeyboardEvent, indice: number) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const siguiente = filasCaptura[indice + 1];
    if (siguiente) campos.current[siguiente.id]?.focus();
  }

  // ── Sin colegio ──────────────────────────────────────────────────────────
  // La primera vez, la pantalla espera a todo lo que decide su forma. Va ANTES de los `return` tempranos de abajo:
  // un gancho después de ellos cambiaría la cuenta de ganchos al abrir una boleta.
  // Con permiso de captura, también las calificaciones guardadas del grupo (llegan por tandas): sin ellas las filas
  // nacían en blanco y crecían al llegar «guardada: 81». `pedidos` se llena en un efecto, así que antes de pedir nada
  // todavía falta alguien: no hay hueco entre «llegaron los alumnos» y «empezó a pedirse».
  const esperandoDatos =
    (boletas === null && errorBoletas == null) ||
    (puedePublicar && ciclos === null) ||
    (puedeCapturar &&
      (!gruposListos ||
        !alcanceResuelto ||
        cursos === null ||
        (grupoId !== '' && !alumnosGrupoListo) ||
        cargandoCalifs ||
        // Todavía sin elegir el grupo, la materia o el periodo que se eligen solos: las filas nacerían después.
        (grupos.length > 0 && !grupoId) ||
        (cursosDelGrupo.length > 0 && !cursoId) ||
        (periodos.length > 0 && !periodo) ||
        alumnosDelGrupo.some((a) => !pedidos.current.has(a.id))));
  const [cargaInicialHecha, setCargaInicialHecha] = React.useState(false);
  React.useEffect(() => {
    if (!esperandoDatos) setCargaInicialHecha(true);
  }, [esperandoDatos]);

  if (!tenantId) {
    return (
      <Pagina titulo="Boletas" descripcion={AVISO_SEP}>
        <EstadoVacio
          titulo="Tu usuario no tiene colegio asignado"
          descripcion="Las boletas pertenecen a un plantel. Pide a administración que te asocie a uno."
        />
      </Pagina>
    );
  }

  if (!permisos.puedeVerBoletas) {
    return (
      <Pagina titulo="Boletas" descripcion={AVISO_SEP}>
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve boletas ni calificaciones"
          descripcion="Las calificaciones y boletas son del aula y de la dirección académica. Si necesitas un dato escolar, pídeselo a quien lleve la captura del plantel."
        />
      </Pagina>
    );
  }

  // ── El alumno de preescolar y primaria: su boleta en versión visual ──────
  // Decisión de Adam (05-12-2026 19:59 UTC): todos los niveles ven su boleta publicada. Qué versión toca lo
  // decide el dominio con su nivel y el grado de su grupo (`presentacionDeBoleta`): visual simple (preescolar y
  // 1.º a 3.º), con color (4.º a 6.º) o la hoja completa de siempre (secundaria en adelante, más abajo). Mientras
  // la lista llega o si no hay ninguna publicada todavía no se sabe el grado, y ahí manda el nivel de su sesión.
  const presentacionDelAlumnoActual = esAlumno ? presentacionDelAlumno(boletas as BoletaDelAlumno[] | null) : null;
  const nivelChico = yo?.nivelAlumno === 'PREESCOLAR' || yo?.nivelAlumno === 'PRIMARIA';
  const boletaVisual = esAlumno && (presentacionDelAlumnoActual ? presentacionDelAlumnoActual !== 'COMPLETA' : nivelChico);
  if (boletaVisual) {
    return (
      <Pagina titulo="Mi boleta" descripcion="La boleta que tu colegio publicó.">
        {errorBoletas != null && <EstadoError error={errorBoletas} onReintentar={() => void cargarBoletas()} />}
        {errorBoletas == null && (
          <BoletaDelAlumnoVisual boletas={boletas as BoletaDelAlumno[] | null} pedida={boletaDeLaUrl} />
        )}
      </Pagina>
    );
  }

  // ── Modo hoja: la boleta como va a salir de la impresora ─────────────────
  if (abierta) {
    return (
      <>
        <EstilosDeImpresion />
        <Stack spacing={3}>
          <Box className="ae-solo-pantalla">
            <Pagina
              titulo={`Boleta de ${abierta.alumno.persona.nombre}`}
              descripcion={
                <>
                  {periodoLegible(abierta.periodo)} · ciclo {abierta.ciclo.nombre}. Así queda en
                  papel: sin menú, sin botones y con el membrete del colegio.{' '}
                  {!abierta.publicada && veBorradores &&
                    'Esta boleta todavía no está publicada, así que la familia no la ve.'}
                </>
              }
              acciones={
                <>
                  <Button startIcon={<ArrowBackIcon />} onClick={() => setAbierta(null)}>
                    Volver a la lista
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<PrintIcon />}
                    onClick={() => window.print()}
                  >
                    Imprimir
                  </Button>
                </>
              }
            />
          </Box>
          <HojaDeBoleta
            boleta={abierta}
            marca={marca}
            grupo={grupoDe[abierta.alumnoId] ?? null}
          />
        </Stack>
      </>
    );
  }

  // ── Pantalla ─────────────────────────────────────────────────────────────
  const cargandoBoletas = boletas === null;

  return (
    <Pagina
      titulo="Boletas"
      descripcion={
        esAlumno
          ? `Tus boletas publicadas. Se pueden abrir e imprimir. ${AVISO_SEP}`
          : permisos.esTutor
          ? `Las boletas publicadas de tus hijos. Se pueden abrir e imprimir. ${AVISO_SEP}`
          : `Se capturan por grupo, se publican por periodo y se imprimen desde aquí. ${AVISO_SEP}`
      }
    >
      {errorBoletas != null && <EstadoError error={errorBoletas} onReintentar={() => void cargarBoletas()} />}

      <FilaKpis>
        {cargandoBoletas ? (
          <KpisEsqueleto n={esAlumno ? 1 : permisos.esTutor ? 2 : 3} />
        ) : (
          <>
            <Kpi
              etiqueta="Boletas publicadas"
              valor={numero(publicadas)}
              ayuda={
                listaPropia
                  ? 'las que puedes abrir e imprimir'
                  : `de ${numero(boletas!.length)} generadas en el plantel`
              }
              tono="exito"
              icono={<DescriptionOutlinedIcon />}
              href="#boletas"
              etiquetaEnlace="Ver las boletas"
            />
            {veBorradores && (
              <Kpi
                etiqueta="Sin publicar"
                valor={numero(borradores)}
                ayuda="capturadas pero invisibles para la familia"
                tono={borradores > 0 ? 'aviso' : 'neutro'}
                detalle="Una boleta sin publicar existe en el sistema y nadie de la familia la ve. Publicar es lo que la entrega."
                icono={<PublishIcon />}
                href={puedePublicar ? '#publicar' : '#boletas'}
                etiquetaEnlace={puedePublicar ? 'Ir a publicar' : 'Ver las boletas'}
              />
            )}
            {!esAlumno && (
            <Kpi
              etiqueta="Alumnos con boleta"
              valor={numero(new Set((boletas ?? []).map((b) => b.alumnoId)).size)}
              ayuda={
                periodos.length === 0
                  ? 'todavía no hay ningún periodo'
                  : `en ${periodos.length === 1 ? 'el periodo' : 'los periodos'} ${periodos.map(periodoLegible).join(' y ')}`
              }
              icono={<GradingIcon />}
              href="#boletas"
              etiquetaEnlace="Ver las boletas"
            />
            )}
          </>
        )}
      </FilaKpis>

      {/* La primera vez, UN solo bloque en lugar de las secciones: la captura (grupo, materia y alumnos) y la lista se
          arman con datos que llegan en tandas, y cada tanda movía lo de abajo (CLS). Al llegar todo, el bloque se quita
          y entran las secciones completas. Cambiar de grupo después no lo vuelve a poner. */}
      {!cargaInicialHecha ? (
        <Cargando etiqueta="Cargando las boletas…" alto={560} />
      ) : (
        <>
        {/* ── Captura por grupo ───────────────────────────────────────────── */}
        {puedeCapturar && (
          <Seccion
            titulo="Capturar calificaciones"
            descripcion={`Un grupo y una materia por pantalla. La escala del colegio va de ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}; por debajo de ${CALIFICACION_APROBATORIA} la boleta la marca como materia a recuperar.`}
          >
            <Card>
              <CardContent>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
                  }}
                >
                  <TextField
                    select
                    size="small"
                    label="Grupo"
                    fullWidth
                    value={grupos.some((g) => g.id === grupoId) ? grupoId : ''}
                    onChange={(e) => setGrupoId(e.target.value)}
                    disabled={grupos.length === 0}
                    // En el teléfono «Ing. en Sistemas 3er cuatrimestre · Universidad» no cabe y el selector lo corta con «…»:
                    // el texto entero va en `title` (capataz: texto-truncado-sin-tooltip).
                    slotProps={{
                      select: {
                        SelectDisplayProps: {
                          title: (() => {
                            const g = grupos.find((x) => x.id === grupoId);
                            return g ? `${g.nombre} · ${nivelLegible(g.nivel)}` : undefined;
                          })(),
                        } as React.HTMLAttributes<HTMLDivElement>,
                      },
                    }}
                    helperText={
                      grupos.length === 0 ? 'Todavía no hay grupos con alumnos inscritos.' : ' '
                    }
                  >
                    {grupos.map((g) => (
                      <MenuItem key={g.id} value={g.id}>
                        {g.nombre} · {nivelLegible(g.nivel)}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    select
                    size="small"
                    label="Materia"
                    fullWidth
                    value={cursosDelGrupo.some((c) => c.id === cursoId) ? cursoId : ''}
                    onChange={(e) => setCursoId(e.target.value)}
                    disabled={cursosDelGrupo.length === 0}
                    helperText={
                      cursosDelGrupo.length === 0
                        ? permisos.rol === 'DOCENTE'
                          ? 'No das ninguna materia de este grupo ahora mismo. Cuenta la asignación vigente, no quién figure como titular histórico.'
                          : 'Este grupo no tiene materias dadas de alta.'
                        : ' '
                    }
                  >
                    {cursosDelGrupo.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.nombre}
                      </MenuItem>
                    ))}
                  </TextField>

                  {periodoNuevo || periodos.length === 0 ? (
                    <TextField
                      size="small"
                      label="Periodo nuevo"
                      fullWidth
                      value={periodo}
                      onChange={(e) => setPeriodo(e.target.value)}
                      helperText={`El colegio usa ${periodos[0] ?? '2026-T1'}. Se escribe una vez y luego ya sale en la lista.`}
                    />
                  ) : (
                    <TextField
                      select
                      size="small"
                      label="Periodo"
                      fullWidth
                      value={periodos.includes(periodo) ? periodo : ''}
                      onChange={(e) => setPeriodo(e.target.value)}
                      helperText=" "
                    >
                      {periodos.map((p) => (
                        <MenuItem key={p} value={p}>
                          {periodoLegible(p)}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </Box>

                {periodos.length > 0 && (
                  <Button size="small" onClick={() => setPeriodoNuevo((v) => !v)}>
                    {periodoNuevo ? 'Elegir un periodo que ya existe' : 'Capturar en un periodo nuevo'}
                  </Button>
                )}
              </CardContent>
            </Card>

            {alumnos === null || (cargandoCalifs && filasCaptura.length === 0) ? (
              <Card>
                <CardContent>
                  <LinearProgress />
                  <Typography variant="body2" sx={{ mt: 1.5, color: 'var(--ae-texto-suave)' }}>
                    Leyendo lo que ya está capturado en este grupo…
                  </Typography>
                </CardContent>
              </Card>
            ) : filasCaptura.length === 0 ? (
              <EstadoVacio
                icono={<GradingIcon />}
                titulo={
                  cursosDelGrupo.length === 0
                    ? 'Elige un grupo con materias'
                    : 'Este grupo no tiene alumnos activos'
                }
                descripcion={
                  cursosDelGrupo.length === 0
                    ? 'La captura necesita una materia: es lo que decide qué columna de la boleta se está llenando.'
                    : 'Los alumnos dados de baja no se califican. Si esperabas ver a alguien, revisa su alta en Alumnos.'
                }
              />
            ) : (
              <Card>
                {esTelefono ? (
                  /* Teléfono: una ficha por alumno (nombre arriba; nota y observaciones debajo), no tres columnas apretadas. */
                  <>
                    <Box component="ul" aria-label="Alumnos y su calificación" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                      {filasCaptura.map((f, i) => (
                        <Box
                          component="li"
                          key={f.id}
                          sx={{
                            display: 'grid',
                            gridTemplateColumns: '104px minmax(0, 1fr)',
                            gap: '8px 12px',
                            alignItems: 'start',
                            p: 2,
                            borderBottom: '1px solid var(--ae-borde)',
                          }}
                        >
                          <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>{celdaAlumno(f)}</Box>
                          <Box>{campoCalificacion(f, i)}</Box>
                          <Box sx={{ minWidth: 0 }}>{campoObservaciones(f)}</Box>
                        </Box>
                      ))}
                    </Box>
                    <Typography variant="body2" sx={{ p: 2, color: 'var(--ae-texto-suave)', maxWidth: '60ch' }}>
                      {numero(filasCaptura.length)} alumnos activos. Enter baja a la siguiente fila.
                      «Guardar» manda de una vez todas las que hayas cambiado, y si alguna se rechaza
                      te dice cuál y por qué sin perder lo tecleado en las demás.
                    </Typography>
                  </>
                ) : (
                <Box className="ae-scroll-fino" data-scroll-x sx={{ width: '100%', overflowX: 'auto' }}>
                  <Box
                    component="table"
                    sx={{
                      width: '100%',
                      minWidth: 620,
                      borderCollapse: 'collapse',
                      '& th, & td': {
                        padding: '4px 12px',
                        textAlign: 'left',
                        borderBottom: '1px solid var(--ae-borde)',
                        verticalAlign: 'middle',
                      },
                      // Campos de 32 px en la tabla (ratón): la fila queda en 41 px. Al dedo no hay tabla (ver `esTelefono`).
                      '& .MuiOutlinedInput-root': { height: 32, minHeight: 32 },
                      '& .MuiOutlinedInput-input': { height: 32, boxSizing: 'border-box', py: 0 },
                      '& th': {
                        backgroundColor: 'var(--ae-superficie-hundida)',
                        fontWeight: 700,
                        fontSize: 'var(--ae-texto-sm)',
                        position: 'sticky',
                        top: 0,
                        zIndex: 'var(--ae-capa-pegajosa)',
                      },
                    }}
                  >
                    <caption
                      style={{
                        captionSide: 'bottom',
                        padding: '12px',
                        textAlign: 'left',
                        color: 'var(--ae-texto-suave)',
                        fontSize: 'var(--ae-texto-sm)',
                      }}
                    >
                      {numero(filasCaptura.length)} alumnos activos. Enter baja a la siguiente fila.
                      «Guardar» manda de una vez todas las que hayas cambiado, y si alguna se rechaza
                      te dice cuál y por qué sin perder lo tecleado en las demás.
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Alumno</th>
                        <th scope="col" style={{ width: 130 }}>
                          Calificación
                        </th>
                        <th scope="col">Observaciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasCaptura.map((f, i) => (
                        <tr key={f.id}>
                          <td>{celdaAlumno(f, true)}</td>
                          <td>{campoCalificacion(f, i)}</td>
                          <td>{campoObservaciones(f)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Box>
                </Box>
                )}

                <Box sx={{ p: 2, borderTop: '1px solid var(--ae-borde)' }}>
                  {guardando && <LinearProgress variant="determinate" value={avance} sx={{ mb: 2 }} />}
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={2}
                    alignItems={{ sm: 'center' }}
                    justifyContent="space-between"
                  >
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {pendientes.length === 0
                        ? 'Nada por guardar: la tabla coincide con lo que hay en el sistema.'
                        : `${pendientes.length} ${pendientes.length === 1 ? 'fila cambiada' : 'filas cambiadas'}` +
                          (conError.length > 0 ? `, ${conError.length} con un problema` : '')}
                    </Typography>
                    <Stack direction="row" spacing={1}>
                      {pendientes.length > 0 && !guardando && (
                        <Button onClick={() => setEdicion({})}>Descartar cambios</Button>
                      )}
                      <Button
                        variant="contained"
                        disabled={listas.length === 0 || guardando}
                        onClick={() => void guardarGrupo()}
                      >
                        {guardando
                          ? `Guardando… ${avance}%`
                          : listas.length === 0
                            ? 'Guardar'
                            : `Guardar ${listas.length} ${listas.length === 1 ? 'calificación' : 'calificaciones'}`}
                      </Button>
                    </Stack>
                  </Stack>
                </Box>
              </Card>
            )}
          </Seccion>
        )}

        {/* ── Publicación ─────────────────────────────────────────────────── */}
        {puedePublicar && (
          <Seccion
            id="publicar"
            titulo="Publicar el periodo"
            descripcion="Congela lo capturado en una boleta por alumno y se la enseña a la familia."
          >
            <Card>
              <CardContent>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  }}
                >
                  <TextField
                    select
                    size="small"
                    label="Ciclo escolar"
                    fullWidth
                    value={(ciclos ?? []).some((c) => c.id === cicloPub) ? cicloPub : ''}
                    onChange={(e) => setCicloPub(e.target.value)}
                    disabled={(ciclos ?? []).length === 0}
                    // Antes esto era un campo de texto libre titulado «ID ciclo
                    // escolar» donde había que teclear un cuid de 25 caracteres.
                    helperText={(ciclos ?? []).length === 0 ? 'Sin ciclos dados de alta.' : ' '}
                  >
                    {(ciclos ?? []).map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.nombre}
                        {c.vigente ? ' · vigente' : ''}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    select={periodos.length > 0}
                    size="small"
                    label="Periodo"
                    fullWidth
                    value={periodoPub}
                    onChange={(e) => setPeriodoPub(e.target.value)}
                    helperText=" "
                  >
                    {periodos.map((p) => (
                      <MenuItem key={p} value={p}>
                        {periodoLegible(p)}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>

                <Stack direction="row" spacing={2} alignItems="center" sx={{ mt: 2, flexWrap: 'wrap', gap: 1 }}>
                  <Button
                    variant="contained"
                    startIcon={<PublishIcon />}
                    disabled={!cicloPub || !periodoPub.trim() || publicando}
                    onClick={() => void publicar()}
                  >
                    {publicando ? 'Publicando…' : 'Publicar boletas'}
                  </Button>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Alcanza a todos los alumnos con grupo en ese ciclo, no solo al que estés viendo.
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          </Seccion>
        )}

        {/* ── Lista ───────────────────────────────────────────────────────── */}
        <Seccion
          id="boletas"
          titulo={esAlumno ? 'Mis boletas' : permisos.esTutor ? 'Boletas de tus hijos' : 'Boletas del plantel'}
          descripcion={
            listaPropia
              ? 'Solo salen las publicadas. Las que el colegio no ha entregado todavía no se ven desde aquí.'
              : 'Abre una para verla como sale en papel.'
          }
        >
          {!cargandoBoletas && (boletas ?? []).length > 0 && (
            <Card component="search" aria-label="Filtros de boletas">
              <CardContent>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
                  }}
                >
                  <TextField
                    select
                    size="small"
                    label="Periodo"
                    fullWidth
                    SelectProps={{ displayEmpty: true }}
                    InputLabelProps={{ shrink: true }}
                    value={filtroPeriodo}
                    onChange={(e) => setFiltroPeriodo(e.target.value)}
                  >
                    <MenuItem value="">Todos los periodos</MenuItem>
                    {periodos.map((p) => (
                      <MenuItem key={p} value={p}>
                        {periodoLegible(p)}
                      </MenuItem>
                    ))}
                  </TextField>

                  {veBorradores && (
                    <TextField
                      select
                      size="small"
                      label="Estado"
                      fullWidth
                      value={filtroEstado}
                      onChange={(e) => setFiltroEstado(e.target.value as typeof filtroEstado)}
                    >
                      <MenuItem value="todas">Publicadas y borradores</MenuItem>
                      <MenuItem value="publicadas">Solo publicadas</MenuItem>
                      <MenuItem value="borradores">Solo sin publicar</MenuItem>
                    </TextField>
                  )}

                  {!esAlumno && (
                    <TextField
                      size="small"
                      label="Buscar alumno"
                      fullWidth
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
                    />
                  )}
                </Box>
              </CardContent>
            </Card>
          )}

          <Tabla<FilaBoleta>
            filas={filasBoletas}
            columnas={columnas}
            // Si no caben en la tarjeta (tableta, laptop con el menú abierto) se esconden en este orden.
            secundarias={['materias', 'periodo', 'grupo']}
            cargando={cargandoBoletas}
            etiqueta="Boletas"
            onClicFila={(f) => setAbierta(f.boleta)}
            vacio={{
              titulo: esAlumno
                ? 'Todavía no hay boleta publicada'
                : listaPropia
                ? 'Todavía no hay boletas publicadas'
                : (boletas ?? []).length === 0
                  ? 'Sin boletas en el plantel'
                  : 'Ninguna boleta coincide con el filtro',
              descripcion: listaPropia
                ? 'El colegio publica la boleta al cerrar cada periodo. Hasta entonces no hay nada que enseñar, aunque las calificaciones ya estén capturadas.'
                : (boletas ?? []).length === 0
                  ? 'Captura las calificaciones de un periodo y después publícalo: la boleta se genera en ese momento.'
                  : 'Prueba con otro periodo o quita la búsqueda.',
            }}
          />

          {veBorradores && borradores > 0 && (
            <Alert severity="info">
              <AlertTitle>Hay {numero(borradores)} boletas sin publicar</AlertTitle>
              Existen y se pueden imprimir desde aquí, pero ninguna familia las ve. Se entregan
              publicando el periodo.
            </Alert>
          )}
        </Seccion>
        </>
      )}
    </Pagina>
  );
}

/** Columnas de la lista. Fuera del componente: no dependen de su estado. */
function columnasBoleta(
  veEstadoPublicacion: boolean,
  abrir: (b: BoletaConSnapshot) => void,
): GridColDef<FilaBoleta>[] {
  const columnas: GridColDef<FilaBoleta>[] = [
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
    { field: 'grupo', headerName: 'Grupo', minWidth: 160, flex: 1 },
    {
      field: 'periodo',
      headerName: 'Periodo',
      width: 170,
      renderCell: (p) => periodoLegible(p.row.periodo),
    },
    { field: 'materias', headerName: 'Materias', width: 100, type: 'number' },
    {
      field: 'promedio',
      headerName: 'Promedio',
      width: 110,
      type: 'number',
      renderCell: (p) =>
        p.row.promedio === null ? (
          <span style={{ color: 'var(--ae-texto-tenue)' }}>—</span>
        ) : (
          <span
            className="ae-cifras"
            style={{
              fontWeight: 700,
              color: esAprobatoria(p.row.promedio) ? undefined : 'var(--ae-peligro)',
            }}
          >
            {comoCalificacion(p.row.promedio)}
          </span>
        ),
    },
  ];

  if (veEstadoPublicacion) {
    columnas.push({
      field: 'publicada',
      headerName: 'Estado',
      width: 130,
      renderCell: (p) =>
        p.row.publicada ? (
          <Chip size="small" color="success" variant="outlined" label="Publicada" />
        ) : (
          <Tooltip title="La familia no la ve todavía">
            <Chip size="small" variant="outlined" label="Sin publicar" />
          </Tooltip>
        ),
    });
  }

  columnas.push({
    field: 'id',
    headerName: 'Documento',
    width: 130,
    sortable: false,
    // Una fila que solo se abre con el ratón no se abre con el teclado: el
    // clic de fila es el atajo, este botón es el camino.
    renderCell: (p) => (
      <Button
        size="small"
        startIcon={<PrintIcon fontSize="small" />}
        onClick={(e) => {
          e.stopPropagation();
          abrir(p.row.boleta);
        }}
      >
        Abrir
      </Button>
    ),
  });

  return columnas;
}
