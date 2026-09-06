'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import GroupsIcon from '@mui/icons-material/Groups2Outlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import SearchIcon from '@mui/icons-material/Search';
import FaceIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import type { AlumnoListado, FamiliaListada, GrupoConCiclo } from '@escuela/dominio';
import { NIVELES_ESCOLARES } from '@escuela/dominio';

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
  usePermisos,
  type GridColDef,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { GRUPO_SIN_ASIGNAR, esProhibido, gobiernoPadron, listasPaginadas } from '../../lib/api';

import { AltaDeAlumno } from './_piezas/alta';
import { FichaDeAlumno } from './_piezas/ficha';
import { useFiltros } from './_piezas/filtros';
import {
  NIVEL_LEGIBLE,
  aFilas,
  contar,
  filtrar,
  gruposDelPadron,
  elServidorPuedePaginar,
  numero,
  type FilaAlumno,
} from './_piezas/padron';
import { EditarAlumno } from './_piezas/editar';
import { useAccionesDelPadron } from './_piezas/acciones';

/* ══════════════════════════════════════════════════════════════════════════
   EL PADRÓN DE ALUMNOS

   ── Lo que había ──

   Doscientas dos tarjetas apiladas. Sin buscador, sin orden, sin paginación y
   sin un solo total: para saber cuántos alumnos hay en 3o Primaria B había
   que contarlos con el dedo en la pantalla. Cada tarjeta imprimía además
   «HCT sd-hct-199» —el identificador de la persona en el sistema de
   torniquetes— en la cara de quien atiende ventanilla.

   Y al cargar disparaba 202 peticiones de veredicto facial, una por alumno,
   contra un techo de 120 por minuto.

   ── Lo que contesta esta ──

   Las cuatro preguntas de dirección, en este orden:

     1. ¿Cuántos son y cuántos vienen mañana?  → los indicadores
     2. ¿Quién es este niño y en qué grupo va? → el buscador y la tabla
     3. ¿Por quién no responde nadie?          → la columna de tutores y su filtro
     4. ¿A quién le falta la autorización?     → el filtro de pendientes

   ── Dónde se corta la lista (actualizado 5-sep-2026) ──

   Esto decía «el corte se hace en memoria: `/alumnos` no pagina y devuelve el
   plantel entero de una vez». **Ya pagina.** La tabla pide su página al
   servidor con grupo, nivel y situación, y el paginador se dibuja con el
   `total` que él devuelve.

   El buscador sigue siendo de memoria, y a propósito: el `q` del servidor
   distingue acentos —`?q=martinez` devuelve 0 y `?q=Martínez`, 20— y no mira
   dentro de los tutores. Está medido y razonado en `_piezas/padron.ts`.
   ══════════════════════════════════════════════════════════════════════════ */

const OPCIONES_SITUACION = [
  { valor: 'activos', etiqueta: 'Solo inscritos' },
  { valor: 'todos', etiqueta: 'Inscritos y bajas' },
  { valor: 'bajas', etiqueta: 'Solo bajas' },
] as const;

/* Las etiquetas son cortas a propósito: el desplegable mide un cuarto de la
   tarjeta de filtros y «Sin autorización del rostro» se cortaba a «Sin
   autorización del …». Un filtro que no deja leer en qué está puesto obliga a
   abrirlo para saberlo. */
const OPCIONES_PENDIENTE = [
  { valor: 'todos', etiqueta: 'Todo el padrón' },
  { valor: 'sin-tutor', etiqueta: 'Sin nadie que responda' },
  { valor: 'sin-autorizacion', etiqueta: 'Sin autorizar el rostro' },
  { valor: 'sin-grupo', etiqueta: 'Sin grupo asignado' },
] as const;

export function PantallaAlumnos() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const {
    criterios,
    busquedaEnVivo,
    escribirBusqueda,
    fijar,
    limpiar,
    hayFiltros,
    familiaDelAlta,
    cerrarAlta,
    pagina,
    porPagina,
    fijarPagina,
  } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  /* ── Tres cargas, y cada una responde una cosa distinta ────────────────

     **La página** es la tabla: `/alumnos?pagina&porPagina&q&grupoId&nivel&activo`.
     Hasta hoy llegaban los 202 de un golpe y el corte lo hacía el navegador.
     Con 202 se aguanta; el mismo colegio con dos mil no, y el techo del
     servidor son 500 por página. El corte va donde tiene que ir.

     **El panorama** es el padrón entero, y hace tres cosas que la página no
     puede: los indicadores, el desplegable de grupos con su cuenta de alumnos,
     y los dos filtros que el servidor no sabe aplicar. «31 sin autorizar el
     rostro» es una cifra del PLANTEL: calcularla sobre 25 filas daría 4, que es
     otra cifra y es falsa.

     Que haga falta el padrón entero para cuatro números es un hueco de la API,
     no una decisión: no hay endpoint de conteos. `/tenants/:t/resumen` da
     alumnos y tutores y nada más, y `/health/escuela` solo
     `alumnosSinConsentimientoFacial`. Va aparte y sin bloquear: la tabla pinta
     con su página y los indicadores rellenan después.

     **El contexto** son grupos y familias, que solo sirven para el alta.
     `/grupos` cuelga de AulaController y responde 403 al OPERADOR, así que su
     fallo no puede dejar en blanco una lista de alumnos que sí tenemos. */

  const [paginaPadron, setPaginaPadron] = React.useState<{
    total: number;
    lista: AlumnoListado[];
  } | null>(null);
  const [panorama, setPanorama] = React.useState<AlumnoListado[] | null>(null);
  const [grupos, setGrupos] = React.useState<GrupoConCiclo[]>([]);
  const [familias, setFamilias] = React.useState<FamiliaListada[]>([]);
  const [sinContexto, setSinContexto] = React.useState(false);
  const [cargando, setCargando] = React.useState(true);
  const [cargandoPanorama, setCargandoPanorama] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [alta, setAlta] = React.useState(false);
  const [ficha, setFicha] = React.useState<FilaAlumno | null>(null);
  const [editar, setEditar] = React.useState<FilaAlumno | null>(null);

  /** `true` cuando el servidor puede devolver esta selección ya paginada. */
  const cortaElServidor = elServidorPuedePaginar(criterios);

  const cargarPagina = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const r = await listasPaginadas.alumnos(tenantId, {
        pagina,
        porPagina,
        // `q` NO se manda: el buscador del servidor distingue acentos y no mira
        // dentro de los tutores. Está razonado en `padron.ts`.
        // «Sin grupo asignado» es un filtro del servidor con nombre propio, no
        // la ausencia de filtro: `grupoId=sin-grupo`.
        grupoId:
          criterios.pendiente === 'sin-grupo' ? GRUPO_SIN_ASIGNAR : criterios.grupoId || undefined,
        nivel: criterios.nivel || undefined,
        activo:
          criterios.situacion === 'activos'
            ? true
            : criterios.situacion === 'bajas'
              ? false
              : undefined,
      });
      setPaginaPadron({ total: r.total, lista: r.lista });
    } catch (e) {
      setPaginaPadron(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [
    tenantId,
    pagina,
    porPagina,
    criterios.grupoId,
    criterios.nivel,
    criterios.situacion,
    criterios.pendiente,
  ]);

  const cargarPanorama = React.useCallback(async () => {
    if (!tenantId) return;
    setCargandoPanorama(true);
    try {
      setPanorama(await gobiernoPadron.alumnos(tenantId));
    } catch {
      setPanorama(null);
    } finally {
      setCargandoPanorama(false);
    }
  }, [tenantId]);

  const cargarContexto = React.useCallback(async () => {
    if (!tenantId) return;
    // `/grupos` es AulaController (sin OPERADOR). No lo pedimos si no hay aula.
    const gruposP = permisos.puedeVerAula
      ? gobiernoPadron.grupos(tenantId)
      : Promise.resolve([] as GrupoConCiclo[]);
    const [g, f] = await Promise.allSettled([
      gruposP,
      gobiernoPadron.familias(tenantId),
    ]);
    if (g.status === 'fulfilled') setGrupos(g.value);
    if (f.status === 'fulfilled') setFamilias(f.value);
    setSinContexto(
      (permisos.puedeVerAula && g.status === 'rejected') || f.status === 'rejected',
    );
  }, [tenantId, permisos.puedeVerAula]);

  React.useEffect(() => {
    void cargarPagina();
  }, [cargarPagina]);

  React.useEffect(() => {
    void cargarPanorama();
    void cargarContexto();
  }, [cargarPanorama, cargarContexto]);

  /* El alta puede llegar pedida desde Familias, con la familia ya elegida. */
  React.useEffect(() => {
    if (familiaDelAlta) setAlta(true);
  }, [familiaDelAlta]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  /** El padrón entero. Para los indicadores y los filtros locales. */
  const todas = React.useMemo(() => aFilas(panorama ?? []), [panorama]);
  const recuento = React.useMemo(() => contar(todas), [todas]);
  const gruposConAlumnos = React.useMemo(() => gruposDelPadron(todas), [todas]);

  /** La página que devolvió el servidor. */
  const deLaPagina = React.useMemo(() => aFilas(paginaPadron?.lista ?? []), [paginaPadron]);

  /* Con «sin nadie que responda» o «sin autorizar el rostro» no se puede
     paginar contra el servidor: no los sabe aplicar. Se corta aquí sobre el
     padrón entero y la tabla pagina en el navegador. */
  const filtradasEnCasa = React.useMemo(() => filtrar(todas, criterios), [todas, criterios]);

  const filas = cortaElServidor ? deLaPagina : filtradasEnCasa;
  const total = cortaElServidor ? (paginaPadron?.total ?? 0) : filtradasEnCasa.length;

  const nivelesPresentes = React.useMemo(
    () => NIVELES_ESCOLARES.filter((n) => todas.some((f) => f.nivel === n)),
    [todas],
  );

  const recargar = React.useCallback(() => {
    void cargarPagina();
    void cargarPanorama();
  }, [cargarPagina, cargarPanorama]);

  const acciones = useAccionesDelPadron({ tenantId, onCambio: recargar });

  /* ── Las tres props que decidían si la tabla se repinta ────────────────
   *
   * `Tabla` lleva `React.memo`, pero la comparación es superficial: un
   * `vacio={{...}}`, un `extra={{...}}` o un `onClicFila={(f) => ...}`
   * escritos en el JSX son objetos nuevos en cada render y el memo falla
   * siempre. Con el buscador delante eso significa repintar las 225 celdas de
   * la rejilla en cada tecla, aunque la lista no haya cambiado —que es
   * exactamente lo que pasa ahora que el texto se difiere—.
   *
   * Con esto, teclear no toca la tabla hasta que cambia de verdad lo que
   * enseña. */

  const abrirFicha = React.useCallback((f: FilaAlumno) => setFicha(f), []);

  const vacioDeLaTabla = React.useMemo(
    () => ({
      titulo: 'Ningún alumno coincide',
      descripcion:
        'Con estos filtros no queda nadie que enseñar. Quítalos para ver el padrón completo.',
      accion: (
        <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
          Quitar filtros
        </Button>
      ),
    }),
    [limpiar],
  );

  /* El paginador de verdad: en modo servidor el DataGrid no recorta nada —ya
     vienen recortadas— y `rowCount` es lo que le dice cuántas páginas dibujar.
     Sin `total` no habría paginador. */
  const extraDeLaTabla = React.useMemo(
    () => ({
      paginationMode: (cortaElServidor ? 'server' : 'client') as 'server' | 'client',
      rowCount: cortaElServidor ? total : undefined,
      paginationModel: { page: pagina - 1, pageSize: porPagina },
      onPaginationModelChange: (m: { page: number; pageSize: number }) =>
        fijarPagina(m.page + 1, m.pageSize),
      initialState: undefined,
    }),
    [cortaElServidor, total, pagina, porPagina, fijarPagina],
  );

  /* La ficha guarda una copia de la fila, así que tras recargar enseñaría
     datos viejos —«Dado de baja» seguido de un botón que dice «Dar de baja»—.
     Se vuelve a buscar por id en lo que acaba de llegar. */
  const fichaViva = React.useMemo(() => {
    if (!ficha) return null;
    return (
      deLaPagina.find((f) => f.id === ficha.id) ?? todas.find((f) => f.id === ficha.id) ?? ficha
    );
  }, [ficha, deLaPagina, todas]);

  /* ── Alta ──────────────────────────────────────────────────────────── */

  function cerrarFormularioDeAlta() {
    setAlta(false);
    if (familiaDelAlta) cerrarAlta();
  }

  function tras(nombre: string) {
    cerrarFormularioDeAlta();
    aviso.exito(
      `${nombre} ya está en el padrón. Falta que su tutor autorice el rostro para poder enrolarlo.`,
    );
    recargar();
    void cargarContexto();
  }

  /* ── Columnas ──────────────────────────────────────────────────────── */

  /* Memoizadas, y no por gusto: el DataGrid decide si vuelve a procesar la
     rejilla comparando la IDENTIDAD del array de columnas. Escrito suelto,
     nacía uno nuevo en cada render —o sea, en cada tecla del buscador de
     arriba— y la tabla entera se daba por cambiada. Medido con 400 alumnos:
     3,2 s de tareas largas para escribir «martinez». No dependen de nada;
     `setFicha` es un asignador de estado, que React garantiza estable. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const columnas: GridColDef<FilaAlumno>[] = React.useMemo(() => [
    {
      field: 'nombre',
      headerName: 'Alumno',
      flex: 1.4,
      minWidth: 220,
      display: 'flex',
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography
            variant="body2"
            noWrap
            title={p.row.nombre}
            sx={{ color: p.row.activo ? undefined : 'var(--ae-texto-tenue)' }}
          >
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'grupo',
      headerName: 'Grupo',
      width: 150,
      display: 'flex',
      renderCell: (p) =>
        p.row.grupo ? (
          <Typography variant="body2" noWrap>
            {p.row.grupo}
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            Sin grupo
          </Typography>
        ),
    },
    {
      field: 'nivelTexto',
      headerName: 'Nivel',
      width: 120,
      // Orden pedagógico y no alfabético: preescolar antes que primaria, o la
      // lista ordenada por nivel pone preparatoria la primera y no significa
      // nada.
      sortComparator: (_a, _b, ca, cb) => {
        const fa = ca.api.getRow(ca.id) as FilaAlumno;
        const fb = cb.api.getRow(cb.id) as FilaAlumno;
        return fa.ordenNivel - fb.ordenNivel;
      },
    },
    {
      field: 'familia',
      headerName: 'Familia',
      flex: 1,
      minWidth: 180,
      display: 'flex',
      renderCell: (p) => (
        <Typography variant="body2" noWrap title={p.row.familia}>
          {p.row.familia}
        </Typography>
      ),
    },
    {
      field: 'tutores',
      headerName: 'Quién responde',
      width: 200,
      display: 'flex',
      valueGetter: (_v, row) => row.tutores.length,
      renderCell: (p) => {
        if (p.row.sinTutor) {
          return (
            <Tooltip title="No hay a quién avisar ni quién autorice su rostro. Se vincula un tutor desde Familias.">
              <Chip size="small" color="error" label="Sin tutor" />
            </Tooltip>
          );
        }
        const primero = p.row.tutores[0]!;
        const resto = p.row.tutores.length - 1;
        return (
          <Tooltip
            title={p.row.tutores
              .map((t) => `${t.nombre} (${t.parentesco})`)
              .join(' · ')}
          >
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap>
                {primero.nombre}
                {resto > 0 ? ` +${resto}` : ''}
              </Typography>
              {p.row.sinQuienAutorice && (
                <Chip size="small" color="warning" variant="outlined" label="sin facultad" />
              )}
            </Stack>
          </Tooltip>
        );
      },
    },
    {
      field: 'autorizoRostro',
      headerName: 'Rostro',
      width: 130,
      display: 'flex',
      renderCell: (p) => (
        <Tooltip
          title={
            p.row.autorizoRostro
              ? 'Según el registro del colegio hay autorización. Abre la ficha para la comprobación completa.'
              : 'Sin autorización del tutor no se puede tomar el rostro. Entra con credencial mientras tanto.'
          }
        >
          <Chip
            size="small"
            variant="outlined"
            color={p.row.autorizoRostro ? 'success' : 'default'}
            label={p.row.autorizoRostro ? 'Autorizado' : 'Sin autorizar'}
          />
        </Tooltip>
      ),
    },
    {
      field: 'activo',
      headerName: 'Situación',
      width: 110,
      display: 'flex',
      renderCell: (p) =>
        p.row.activo ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Inscrito
          </Typography>
        ) : (
          <Chip size="small" variant="outlined" label="Baja" />
        ),
    },
    {
      field: 'ficha',
      headerName: 'Ficha',
      width: 100,
      sortable: false,
      display: 'flex',
      // Un botón de verdad y no solo el clic en la fila: la rejilla no activa
      // filas con el teclado, y sin esto la ficha sería inalcanzable sin ratón.
      renderCell: (p) => (
        <Button size="small" onClick={() => setFicha(p.row)}>
          Ver
        </Button>
      ),
    },
  ], []);

  /* ── Puertas cerradas ──────────────────────────────────────────────── */

  if (!permisos.puedeVerAlumnos) {
    return (
      <Pagina titulo="Alumnos">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve el padrón"
          descripcion={
            permisos.esTutor
              ? 'El padrón del colegio es para el personal del plantel. Lo tuyo está en Familia: ahí ves a tus hijos, sus autorizaciones y sus pagos.'
              : 'El padrón lo llevan dirección y las secretarías. Si necesitas comprobar un dato de un alumno, pídeselo a quien lleve control escolar.'
          }
          accion={
            permisos.esTutor ? (
              <Button component={Link} href="/familia" variant="contained">
                Ir a Familia
              </Button>
            ) : undefined
          }
        />
      </Pagina>
    );
  }

  const padronVacio = !cargando && !hayFiltros && total === 0;
  const permisoDenegado = esProhibido(error);

  return (
    <Pagina
      titulo="Alumnos"
      descripcion="El padrón del plantel: quién está inscrito, en qué grupo va y quién responde por él. No hay fotografías de menores en esta plataforma; el rostro vive en los torniquetes y aquí solo consta la autorización."
      acciones={
        permisos.puedeGestionarAlumnos ? (
          <Button
            variant="contained"
            startIcon={<PersonAddIcon />}
            onClick={() => setAlta(true)}
            disabled={cargando}
          >
            Dar de alta a un alumno
          </Button>
        ) : undefined
      }
    >
      {error != null && (
        <EstadoError
          error={error}
          onReintentar={permisoDenegado ? undefined : () => void cargarPagina()}
        />
      )}

      {sinContexto && !cargando && (
        <Alert severity="info">
          No se pudo consultar la lista de grupos o la de familias, así que el alta de alumnos no
          está disponible desde tu cuenta. La consulta del padrón sí es correcta.
        </Alert>
      )}

      {/* ── Indicadores ─────────────────────────────────────────────── */}
      <FilaKpis>
        {cargandoPanorama ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Alumnos inscritos"
              valor={numero(recuento.activos)}
              tono="marca"
              icono={<PeopleIcon />}
              ayuda={
                recuento.bajas > 0
                  ? `${numero(recuento.total)} en el padrón · ${numero(recuento.bajas)} dados de baja`
                  : `${numero(recuento.total)} en el padrón, ninguna baja`
              }
              detalle="Una baja conserva su expediente y su historial de accesos, pero ya no pasa por el torniquete ni genera colegiatura."
            />
            <Kpi
              etiqueta="Grupos con alumnos"
              valor={numero(recuento.grupos)}
              icono={<GroupsIcon />}
              ayuda={
                recuento.sinGrupo > 0
                  ? `${numero(recuento.sinGrupo)} alumnos todavía sin grupo`
                  : 'todos los inscritos tienen grupo asignado'
              }
            />
            <Kpi
              etiqueta="Sin quien responda"
              valor={numero(recuento.sinTutor + recuento.sinQuienAutorice)}
              tono={recuento.sinTutor + recuento.sinQuienAutorice > 0 ? 'peligro' : 'exito'}
              icono={<PersonOffIcon />}
              ayuda={
                recuento.sinTutor + recuento.sinQuienAutorice === 0
                  ? 'todos tienen un tutor con facultad para autorizar'
                  : `${numero(recuento.sinTutor)} sin ningún tutor · ${numero(recuento.sinQuienAutorice)} con tutores que no pueden autorizar`
              }
              detalle="Sin un tutor con facultad no hay a quién avisar en una urgencia y nadie puede autorizar el uso del rostro del menor."
            />
            <Kpi
              etiqueta="Rostro sin autorizar"
              valor={numero(recuento.sinAutorizacion)}
              tono={recuento.sinAutorizacion > 0 ? 'aviso' : 'exito'}
              icono={<FaceIcon />}
              ayuda={`de ${numero(recuento.activos)} inscritos · entran con credencial mientras tanto`}
              detalle="Es el registro que el colegio guarda del consentimiento. La comprobación completa —avisos caducados, firmas que no valen para biométricos— está en la ficha de cada alumno."
            />
          </>
        )}
      </FilaKpis>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <Card component="search" aria-label="Buscador del padrón">
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              // Cuatro columnas, y el buscador ocupa dos. Se probó meter los
              // cinco controles en una sola fila de seis columnas y el valor
              // elegido de cada desplegable se cortaba a «Todos lo…»: un
              // filtro que no deja leer en qué está puesto no es un filtro.
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(4, minmax(0, 1fr))',
              },
            }}
          >
            <TextField
              size="small"
              label="Buscar alumno, familia o tutor"
              fullWidth
              sx={{ gridColumn: { sm: 'span 2' } }}
              value={busquedaEnVivo}
              onChange={(e) => escribirBusqueda(e.target.value)}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />

            <TextField
              select
              size="small"
              label="Grupo"
              fullWidth
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
              value={gruposConAlumnos.some((g) => g.id === criterios.grupoId) ? criterios.grupoId : ''}
              /* Elegir un grupo y «Sin grupo asignado» a la vez es una
                 contradicción, y el servidor resuelve la contradicción por su
                 cuenta: `grupoId=sin-grupo` gana y la pantalla se queda
                 enseñando «3o Primaria B» encima de una lista de alumnos sin
                 grupo. Se apagan el uno al otro. */
              onChange={(e) =>
                fijar(
                  criterios.pendiente === 'sin-grupo' && e.target.value !== ''
                    ? { grupoId: e.target.value, pendiente: 'todos' }
                    : { grupoId: e.target.value },
                )
              }
            >
              <MenuItem value="">Todos los grupos</MenuItem>
              {gruposConAlumnos.map((g) => (
                <MenuItem key={g.id} value={g.id}>
                  {g.nombre} ({numero(g.alumnos)})
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Nivel"
              fullWidth
              SelectProps={{ displayEmpty: true }}
              InputLabelProps={{ shrink: true }}
              value={criterios.nivel}
              onChange={(e) => fijar({ nivel: e.target.value })}
            >
              <MenuItem value="">Todos los niveles</MenuItem>
              {nivelesPresentes.map((n) => (
                <MenuItem key={n} value={n}>
                  {NIVEL_LEGIBLE[n]}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Qué falta"
              fullWidth
              value={criterios.pendiente}
              onChange={(e) =>
                fijar(
                  e.target.value === 'sin-grupo'
                    ? { pendiente: e.target.value, grupoId: '' }
                    : { pendiente: e.target.value },
                )
              }
              helperText="Las tres listas de trabajo del padrón."
            >
              {OPCIONES_PENDIENTE.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Situación"
              fullWidth
              value={criterios.situacion}
              onChange={(e) => fijar({ situacion: e.target.value })}
            >
              {OPCIONES_SITUACION.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {(hayFiltros || !cortaElServidor) && (
            <Stack
              direction="row"
              spacing={1}
              sx={{ mt: 2, flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
            >
              {hayFiltros && (
                <>
                  <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                    Quitar filtros
                  </Button>
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`${numero(total)} ${total === 1 ? 'alumno' : 'alumnos'}${
                      cargandoPanorama ? '' : ` de ${numero(recuento.total)}`
                    }`}
                  />
                </>
              )}
              {/* El único sitio donde se dice que este filtro no lo hace el
                  servidor. Sin la frase, la persona no entiende por qué esta
                  lista tarda más que la de al lado. */}
              {!cortaElServidor && (
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {criterios.busqueda.trim() !== ''
                    ? 'La búsqueda se hace en el navegador para que «gomez» siga encontrando a Gómez.'
                    : 'Este filtro se calcula en el navegador: hace falta el padrón completo.'}
                </Typography>
              )}
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* ── La tabla ────────────────────────────────────────────────── */}
      {cargando ? (
        <Cargando etiqueta="Cargando el padrón del plantel…" alto={320} />
      ) : padronVacio && !error ? (
        <EstadoVacio
          icono={<SchoolIcon />}
          titulo="Todavía no hay ningún alumno en el padrón"
          descripcion={
            permisos.puedeGestionarAlumnos
              ? 'El padrón se construye familia por familia: primero se crea la familia con su tutor, y después se da de alta a cada hijo dentro de ella. Hasta que haya alumnos, ni los torniquetes ni la cobranza tienen a quién aplicarse.'
              : 'Nadie ha dado de alta a ningún alumno todavía. Eso lo hace dirección o control escolar.'
          }
          accion={
            permisos.puedeGestionarAlumnos ? (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button component={Link} href="/familias" variant="contained">
                  Empezar por las familias
                </Button>
                {familias.length > 0 && (
                  <Button startIcon={<PersonAddIcon />} onClick={() => setAlta(true)}>
                    Dar de alta a un alumno
                  </Button>
                )}
              </Stack>
            ) : undefined
          }
        />
      ) : (
        <Seccion
          titulo="Padrón"
          /* «202 alumnos de 202» es ruido: el «de N» solo se escribe cuando
             hay un recorte que explicar. */
          descripcion={`${numero(total)} ${total === 1 ? 'alumno' : 'alumnos'}${
            cargandoPanorama || total === recuento.total ? '' : ` de ${numero(recuento.total)}`
          }${criterios.situacion === 'activos' ? ' · las bajas quedan fuera' : ''}`}
        >
          <Tabla
            filas={filas}
            columnas={columnas}
            cargando={cargando}
            etiqueta="Padrón de alumnos del plantel"
            porPagina={porPagina}
            onClicFila={abrirFicha}
            vacio={vacioDeLaTabla}
            extra={extraDeLaTabla}
          />
        </Seccion>
      )}

      <AltaDeAlumno
        abierto={alta}
        tenantId={tenantId}
        familias={familias}
        grupos={grupos}
        familiaInicial={familiaDelAlta}
        onCerrar={cerrarFormularioDeAlta}
        onCreado={(n) => tras(n)}
      />

      <FichaDeAlumno
        fila={fichaViva}
        tenantId={tenantId}
        puedeGestionar={permisos.puedeGestionarAlumnos}
        puedeGestionarVinculos={permisos.puedeGestionarFamilias}
        acciones={{
          corregir: (a) => {
            setFicha(null);
            setEditar(a);
          },
          darDeBaja: (a) => {
            setFicha(null);
            void acciones.darDeBaja(a);
          },
          reinscribir: (a) => void acciones.reinscribir(a),
          desvincular: (a, t) => void acciones.desvincular(a, t),
        }}
        onCerrar={() => setFicha(null)}
      />

      <EditarAlumno
        alumno={editar}
        grupos={grupos}
        tenantId={tenantId}
        onCerrar={() => setEditar(null)}
        onGuardado={(texto) => {
          setEditar(null);
          aviso.exito(texto);
          recargar();
        }}
      />
    </Pagina>
  );
}
