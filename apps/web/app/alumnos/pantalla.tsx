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
  Skeleton,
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
import DownloadIcon from '@mui/icons-material/FileDownloadOutlined';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import type { AlumnoListado, FamiliaListada, GrupoConCiclo, NivelEscolar } from '@escuela/dominio';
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
  elServidorPuedePaginar,
  numero,
  type FilaAlumno,
  type RecuentoPadron,
} from './_piezas/padron';
import { EditarAlumno } from './_piezas/editar';
import { ColaHikConnect } from './_piezas/cola-hik-connect';
import { useAccionesDelPadron } from './_piezas/acciones';
import { aCsv, descargarCsv, nombreDeArchivo } from './_piezas/csv';
import { fechaEscolarDeHoy } from '../../lib/reloj';
import { COLUMNAS_CSV_PADRON } from './_piezas/padron';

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

/**
 * Las columnas que se esconden, de la primera a la última, cuando el padrón no cabe en su tarjeta
 * (laptop de 1366 px con el menú abierto, tablet): ver `secundarias` en `Tabla`. «Alumno», «Grupo» y
 * «Ficha» nunca se esconden. Nivel sale del grupo, y todo lo escondido está en la ficha del alumno.
 */
const COLUMNAS_SECUNDARIAS = ['nivelTexto', 'activo', 'familia', 'autorizoRostro', 'tutores'] as const;

/** La lista del teléfono no repite el nivel (sale del grupo) ni la familia (sale del nombre y de la ficha). */
const OCULTAS_EN_TELEFONO = ['nivelTexto', 'familia'] as const;

/** Quien no ve el aviso de Hik-Connect no tiene nada que esperar: avisa de inmediato. */
function SinCola({ alTerminar }: { alTerminar: () => void }) {
  React.useEffect(alTerminar, [alTerminar]);
  return null;
}

export function PantallaAlumnos() {
  const yo = useUsuario();
  const permisos = usePermisos();
  /** Caja y prefectura no ven el estado del rostro del menor (Adam, 05-12-2026, b): ni columna, ni cifra, ni filtro. */
  const verRostro = permisos.puedeVerEstadoBiometrico;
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

     **La página** es la tabla: `/alumnos?pagina&porPagina&q&grupoId&nivel&activo&pendiente`.
     El servidor corta TODO (incluido buscador con acentos y tutores).

     **El resumen** son los indicadores y el desplegable de grupos:
     `GET /alumnos/resumen`. Ya no se trae el padrón entero al navegador.

     **El contexto** son solo las familias del alta (bajo demanda). `/grupos`
     del aula ya no hace falta: los grupos vienen en el resumen. */

  const [paginaPadron, setPaginaPadron] = React.useState<{
    total: number;
    lista: AlumnoListado[];
  } | null>(null);
  const [recuento, setRecuento] = React.useState<RecuentoPadron | null>(null);
  const [gruposConAlumnos, setGruposConAlumnos] = React.useState<
    Array<{ id: string; nombre: string; alumnos: number }>
  >([]);
  const [nivelesPresentes, setNivelesPresentes] = React.useState<NivelEscolar[]>([]);
  const [familias, setFamilias] = React.useState<FamiliaListada[]>([]);
  const [gruposAlta, setGruposAlta] = React.useState<GrupoConCiclo[]>([]);
  const [sinContexto, setSinContexto] = React.useState(false);
  /* El aviso de Hik-Connect (`ColaHikConnect`) llega por su cuenta y, si hay algo pendiente, se pinta
     ARRIBA de todo. Si el cuerpo de la pantalla ya estuviera puesto, el aviso lo empujaba 280 px
     (CLS 0.13). Por eso el cuerpo espera a que el aviso sepa qué decir: mientras tanto va un esqueleto
     aparte, que se cambia entero por el cuerpo (nodos distintos, `key` distinta) y no se mueve nada. */
  const [colaLista, setColaLista] = React.useState(false);
  const terminarCola = React.useCallback(() => setColaLista(true), []);
  React.useEffect(() => {
    if (colaLista) return;
    const t = window.setTimeout(() => setColaLista(true), 3000);
    return () => window.clearTimeout(t);
  }, [colaLista]);
  const [cargando, setCargando] = React.useState(true);
  const [cargandoResumen, setCargandoResumen] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [alta, setAlta] = React.useState(false);
  const [ficha, setFicha] = React.useState<FilaAlumno | null>(null);
  const [editar, setEditar] = React.useState<FilaAlumno | null>(null);

  const cortaElServidor = elServidorPuedePaginar(criterios);

  const cargarPagina = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const r = await listasPaginadas.alumnos(tenantId, {
        pagina,
        porPagina,
        q: criterios.busqueda.trim() || undefined,
        grupoId:
          criterios.pendiente === 'sin-grupo'
            ? GRUPO_SIN_ASIGNAR
            : criterios.grupoId || undefined,
        nivel: criterios.nivel || undefined,
        activo:
          criterios.situacion === 'activos'
            ? true
            : criterios.situacion === 'bajas'
              ? false
              : undefined,
        pendiente:
          criterios.pendiente === 'todos' ||
          criterios.pendiente === 'sin-grupo' ||
          (criterios.pendiente === 'sin-autorizacion' && !verRostro)
            ? undefined
            : criterios.pendiente,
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
    criterios.busqueda,
    criterios.grupoId,
    criterios.nivel,
    criterios.situacion,
    criterios.pendiente,
    verRostro,
  ]);

  const cargarResumen = React.useCallback(async () => {
    if (!tenantId) return;
    setCargandoResumen(true);
    try {
      const r = await gobiernoPadron.resumen(tenantId);
      setRecuento({
        total: r.total,
        activos: r.activos,
        bajas: r.bajas,
        grupos: r.grupos,
        sinGrupo: r.sinGrupo,
        sinTutor: r.sinTutor,
        sinQuienAutorice: r.sinQuienAutorice,
        sinAutorizacion: r.sinAutorizacion ?? 0,
      });
      setGruposConAlumnos(r.gruposConAlumnos);
      setNivelesPresentes(
        NIVELES_ESCOLARES.filter((n) => (r.niveles as string[]).includes(n)),
      );
    } catch {
      setRecuento(null);
      setGruposConAlumnos([]);
      setNivelesPresentes([]);
    } finally {
      setCargandoResumen(false);
    }
  }, [tenantId]);

  const cargarFamiliasAlta = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      const pedidos: Promise<unknown>[] = [gobiernoPadron.familias(tenantId)];
      if (permisos.puedeVerAula) pedidos.push(gobiernoPadron.grupos(tenantId));
      const r = await Promise.allSettled(pedidos);
      if (r[0].status === 'fulfilled') setFamilias(r[0].value as FamiliaListada[]);
      else setFamilias([]);
      if (permisos.puedeVerAula && r[1]?.status === 'fulfilled') {
        setGruposAlta(r[1].value as GrupoConCiclo[]);
      } else {
        setGruposAlta([]);
      }
      setSinContexto(r[0].status === 'rejected');
    } catch {
      setFamilias([]);
      setGruposAlta([]);
      setSinContexto(true);
    }
  }, [tenantId, permisos.puedeVerAula]);

  React.useEffect(() => {
    void cargarPagina();
  }, [cargarPagina]);

  React.useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  /* El alta puede llegar pedida desde Familias, con la familia ya elegida. */
  React.useEffect(() => {
    if (familiaDelAlta) setAlta(true);
  }, [familiaDelAlta]);

  React.useEffect(() => {
    if (alta || familiaDelAlta || editar) void cargarFamiliasAlta();
  }, [alta, familiaDelAlta, editar, cargarFamiliasAlta]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  const deLaPagina = React.useMemo(() => aFilas(paginaPadron?.lista ?? []), [paginaPadron]);
  const filas = deLaPagina;
  const total = paginaPadron?.total ?? 0;
  const recuentoSafe: RecuentoPadron = recuento ?? {
    total: 0,
    activos: 0,
    bajas: 0,
    grupos: 0,
    sinGrupo: 0,
    sinTutor: 0,
    sinQuienAutorice: 0,
    sinAutorizacion: 0,
  };

  const recargar = React.useCallback(() => {
    void cargarPagina();
    void cargarResumen();
  }, [cargarPagina, cargarResumen]);

  const acciones = useAccionesDelPadron({ tenantId, onCambio: recargar });

  /* ── Exportar ──────────────────────────────────────────────────────────
     Lo que se descarga es lo que dicen los filtros, no la página visible:
     quien filtra «3o Primaria B» quiere el grupo entero en Excel, no las
     primeras 25 filas. Se pide al servidor en tramos de 500 (su tope) con
     los mismos criterios que la tabla. */
  const [exportando, setExportando] = React.useState(false);
  const exportar = React.useCallback(async () => {
    if (!tenantId || exportando) return;
    setExportando(true);
    try {
      const todos: AlumnoListado[] = [];
      const POR_TRAMO = 500;
      for (let p = 1; p <= 40; p++) {
        const r = await listasPaginadas.alumnos(tenantId, {
          pagina: p,
          porPagina: POR_TRAMO,
          q: criterios.busqueda.trim() || undefined,
          grupoId:
            criterios.pendiente === 'sin-grupo'
              ? GRUPO_SIN_ASIGNAR
              : criterios.grupoId || undefined,
          nivel: criterios.nivel || undefined,
          activo:
            criterios.situacion === 'activos'
              ? true
              : criterios.situacion === 'bajas'
                ? false
                : undefined,
          pendiente:
            criterios.pendiente === 'todos' ||
            criterios.pendiente === 'sin-grupo' ||
            (criterios.pendiente === 'sin-autorizacion' && !verRostro)
              ? undefined
              : criterios.pendiente,
        });
        todos.push(...r.lista);
        if (todos.length >= r.total || r.lista.length < POR_TRAMO) break;
      }
      const filasCsv = aFilas(todos);
      const grupo = gruposConAlumnos.find((g) => g.id === criterios.grupoId)?.nombre;
      descargarCsv(
        nombreDeArchivo(
          'padron',
          grupo ?? (criterios.nivel ? NIVEL_LEGIBLE[criterios.nivel as NivelEscolar] : null),
          criterios.situacion === 'bajas' ? 'bajas' : null,
          fechaEscolarDeHoy(),
        ),
        aCsv(COLUMNAS_CSV_PADRON, filasCsv),
      );
      aviso.exito(
        `Se descargó el padrón con ${numero(filasCsv.length)} ${filasCsv.length === 1 ? 'alumno' : 'alumnos'}.`,
      );
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setExportando(false);
    }
  }, [tenantId, exportando, criterios, gruposConAlumnos, aviso]);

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
    return deLaPagina.find((f) => f.id === ficha.id) ?? ficha;
  }, [ficha, deLaPagina]);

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
    void cargarFamiliasAlta();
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
      /* T1-EXPEDIENTE — el nombre lleva al expediente del alumno.
         `stopPropagation` porque la fila entera abre la vista rápida: sin
         él, pulsar el nombre navegaría Y dejaría un diálogo abierto detrás. */
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography
            component={Link}
            href={`/alumnos/${p.row.id}`}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
            variant="body2"
            noWrap
            title={`Abrir el expediente de ${p.row.nombre}`}
            sx={{
              color: p.row.activo ? 'var(--ae-enlace)' : 'var(--ae-texto-tenue)',
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'grupo',
      headerName: 'Grupo',
      // Con Nivel escondido el grupo es lo único que dice el nivel: «Administración 3er cuatrimestre» no
      // debe cortarse a «Administración 3er …».
      flex: 1.3,
      minWidth: 200,
      display: 'flex',
      renderCell: (p) =>
        p.row.grupo ? (
          <Typography variant="body2" noWrap title={p.row.grupo}>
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
      width: 100,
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
      flex: 0.8,
      minWidth: 200,
      display: 'flex',
      valueGetter: (_v, row) => row.tutores.length,
      renderCell: (p) => {
        if (p.row.mayorDeEdad && p.row.tutores.length === 0) {
          return (
            <Tooltip title="Universidad: es mayor de edad y decide él mismo; no necesita tutor.">
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Él mismo
              </Typography>
            </Tooltip>
          );
        }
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
              <Typography variant="body2" noWrap title={p.row.tutores.map((t) => t.nombre).join(', ')}>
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
      width: 120,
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
      width: 100,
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
      width: 88,
      sortable: false,
      display: 'flex',
      // Un botón de verdad y no solo el clic en la fila: la rejilla no activa
      // filas con el teclado, y sin esto la ficha sería inalcanzable sin ratón.
      // Abre la VISTA RÁPIDA —control de acceso y tutores—; el expediente
      // completo está en el nombre del alumno y dentro de la propia ficha.
      renderCell: (p) => (
        <Button size="small" onClick={() => setFicha(p.row)}>
          Ver
        </Button>
      ),
    },
  ], []);

  /* Sin el estado del rostro (caja, prefectura) la columna «Rostro» no existe: ni «Sin autorizar» ni nada. */
  const columnasVisibles = React.useMemo(
    () => (verRostro ? columnas : columnas.filter((c) => c.field !== 'autorizoRostro')),
    [columnas, verRostro],
  );
  const secundariasVisibles = React.useMemo(
    () => (verRostro ? COLUMNAS_SECUNDARIAS : COLUMNAS_SECUNDARIAS.filter((c) => c !== 'autorizoRostro')),
    [verRostro],
  );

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

      {permisos.puedeGestionarAlumnos && tenantId ? (
        <ColaHikConnect tenantId={tenantId} alTerminar={terminarCola} />
      ) : (
        <SinCola alTerminar={terminarCola} />
      )}

      {!colaLista ? (
        <Box key="esqueleto" role="status" aria-busy aria-label="Cargando el padrón">
          <Stack spacing={3}>
            <FilaKpis>
              <KpisEsqueleto n={verRostro ? 4 : 3} />
            </FilaKpis>
            <Skeleton variant="rounded" height={160} />
            <Skeleton variant="rounded" height={320} />
          </Stack>
        </Box>
      ) : (
      <React.Fragment key="cuerpo">
      {sinContexto && !cargando && (
        <Alert severity="info">
          No se pudo consultar la lista de familias para el alta. La consulta del padrón sí es
          correcta.
        </Alert>
      )}

      {/* En el teléfono el buscador va antes que los indicadores: cuatro
          tarjetas a lo ancho empujaban la búsqueda una pantalla y media hacia
          abajo, y aquí se viene a encontrar a un niño. En escritorio, el orden
          de siempre. `useFlexGap` porque `order` con los márgenes de Stack
          deja huecos desparejos. */}
      <Stack spacing={3} useFlexGap>
        {/* ── Indicadores ─────────────────────────────────────────────── */}
        <Box sx={{ order: { xs: 2, md: 1 } }}>
          <FilaKpis>
            {cargandoResumen ? (
              <KpisEsqueleto n={verRostro ? 4 : 3} />
            ) : (
              <>
                <Kpi
                  etiqueta="Alumnos inscritos"
                  valor={numero(recuentoSafe.activos)}
                  tono="marca"
                  icono={<PeopleIcon />}
                  ayuda={
                    recuentoSafe.bajas > 0
                      ? `${numero(recuentoSafe.total)} en el padrón · ${numero(recuentoSafe.bajas)} dados de baja`
                      : `${numero(recuentoSafe.total)} en el padrón, ninguna baja`
                  }
                  detalle="Una baja conserva su expediente y su historial de accesos, pero ya no pasa por el torniquete ni genera colegiatura."
                />
                <Kpi
                  etiqueta="Grupos con alumnos"
                  valor={numero(recuentoSafe.grupos)}
                  icono={<GroupsIcon />}
                  ayuda={
                    recuentoSafe.sinGrupo > 0
                      ? `${numero(recuentoSafe.sinGrupo)} alumnos todavía sin grupo`
                      : 'todos los inscritos tienen grupo asignado'
                  }
                  detalle="Cuenta los grupos del ciclo en curso que tienen al menos un alumno inscrito. Para ver un grupo, elígelo en el filtro «Grupo»."
                />
                <Kpi
                  etiqueta="Sin quien responda"
                  valor={numero(recuentoSafe.sinTutor + recuentoSafe.sinQuienAutorice)}
                  tono={recuentoSafe.sinTutor + recuentoSafe.sinQuienAutorice > 0 ? 'peligro' : 'exito'}
                  icono={<PersonOffIcon />}
                  ayuda={
                    recuentoSafe.sinTutor + recuentoSafe.sinQuienAutorice === 0
                      ? 'todos tienen un tutor con facultad para autorizar'
                      : `${numero(recuentoSafe.sinTutor)} sin ningún tutor · ${numero(recuentoSafe.sinQuienAutorice)} con tutores que no pueden autorizar`
                  }
                  detalle="Sin un tutor con facultad no hay a quién avisar en una urgencia y nadie puede autorizar el uso del rostro del menor."
                />
                {verRostro && (
                  <Kpi
                    etiqueta="Rostro sin autorizar"
                    valor={numero(recuentoSafe.sinAutorizacion)}
                    tono={recuentoSafe.sinAutorizacion > 0 ? 'aviso' : 'exito'}
                    icono={<FaceIcon />}
                    ayuda={`de ${numero(recuentoSafe.activos)} inscritos · entran con credencial mientras tanto`}
                    detalle="Es el registro que el colegio guarda del consentimiento. La comprobación completa —avisos caducados, firmas que no valen para biométricos— está en la ficha de cada alumno."
                  />
                )}
              </>
            )}
          </FilaKpis>
        </Box>

        {/* ── Filtros ─────────────────────────────────────────────────── */}
        <Card component="search" aria-label="Buscador del padrón" sx={{ order: { xs: 1, md: 2 } }}>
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
                helperText={verRostro ? 'Las tres listas de trabajo del padrón.' : 'Las dos listas de trabajo del padrón.'}
              >
                {OPCIONES_PENDIENTE.filter((o) => verRostro || o.valor !== 'sin-autorizacion').map((o) => (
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

            {hayFiltros && (
              <Stack
                direction="row"
                spacing={1}
                sx={{ mt: 2, flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
              >
                <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${numero(total)} ${total === 1 ? 'alumno' : 'alumnos'}${
                    cargandoResumen ? '' : ` de ${numero(recuentoSafe.total)}`
                  }`}
                />
              </Stack>
            )}
          </CardContent>
        </Card>
      </Stack>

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
            cargandoResumen || total === recuentoSafe.total
              ? ''
              : ` de ${numero(recuentoSafe.total)}`
          }${criterios.situacion === 'activos' ? ' · las bajas quedan fuera' : ''}`}
          acciones={
            <Tooltip title="Descarga lo que dicen los filtros, no solo esta página. Sin CURP ni correos.">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  onClick={() => void exportar()}
                  disabled={exportando || cargando || total === 0}
                >
                  {exportando ? 'Preparando…' : 'Descargar CSV'}
                </Button>
              </span>
            </Tooltip>
          }
        >
          <Tabla
            filas={filas}
            columnas={columnasVisibles}
            cargando={cargando}
            etiqueta="Padrón de alumnos del plantel"
            porPagina={porPagina}
            onClicFila={abrirFicha}
            vacio={vacioDeLaTabla}
            extra={extraDeLaTabla}
            secundarias={secundariasVisibles}
            ocultasEnTelefono={OCULTAS_EN_TELEFONO}
          />
        </Seccion>
      )}
      </React.Fragment>
      )}

      <AltaDeAlumno
        abierto={alta}
        tenantId={tenantId}
        familias={familias}
        grupos={gruposAlta}
        familiaInicial={familiaDelAlta}
        onCerrar={cerrarFormularioDeAlta}
        onCreado={(n) => tras(n)}
      />

      <FichaDeAlumno
        fila={fichaViva}
        tenantId={tenantId}
        puedeGestionar={permisos.puedeGestionarAlumnos}
        puedeGestionarVinculos={permisos.puedeGestionarFamilias}
        verRostro={verRostro}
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
        grupos={gruposAlta}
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
