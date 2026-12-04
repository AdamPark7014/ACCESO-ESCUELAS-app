'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import GroupAddIcon from '@mui/icons-material/GroupAddOutlined';
import KeyIcon from '@mui/icons-material/VpnKeyOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import SearchIcon from '@mui/icons-material/Search';
import type { FamiliaListada } from '@escuela/dominio';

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
import { esProhibido, gobiernoFamilias, listasPaginadas } from '../../lib/api';

import {
  aFilas,
  elServidorPuedePaginar,
  numero,
  type FilaFamilia,
  type HijoDelCenso,
  type RecuentoCenso,
  type TutorDelCenso,
} from './_piezas/censo';
import { useFiltros } from './_piezas/filtros';
import { FichaDeFamilia } from './_piezas/ficha-familia';
import { NuevaFamilia, NuevoTutor, VincularTutor } from './_piezas/formularios';
import { DialogoDeAccesoAlPortal, type ModoDeAcceso } from './_piezas/acceso-portal';
import { EditarFamilia, EditarTutor, EditarVinculo, type VinculoAEditar } from './_piezas/correcciones';
import { useAccionesDeFamilia } from './_piezas/acciones';

/* ══════════════════════════════════════════════════════════════════════════
   FAMILIAS

   ── Lo que había ──

   Tres formularios siempre abiertos y apilados, los tres compartiendo el mismo
   `familiaId` sin que se notara, y debajo 138 tarjetas de texto plano. Cada
   tarjeta imprimía esto, literal, en la cara de la secretaria:

       familiaId cmtndnbe4000036gbfditpxja — úsalo al crear alumnos
       (POST /tenants/:id/alumnos).

   Un identificador de veinticinco caracteres y una ruta REST, con la
   instrucción implícita de copiarlo a mano a otra pantalla. La primera errata
   da de alta al niño en la familia equivocada, y a partir de ahí las entradas
   y salidas se le avisan a otra gente.

   El puente ahora es un botón: «Dar de alta a un hijo» abre Alumnos con esta
   familia ya elegida. Nadie copia nada, y el identificador no se enseña.

   ── Lo que contesta esta ──

     1. ¿Quién responde por este niño?    → la ficha, hijo por hijo, con parentesco
     2. ¿Cómo lo contacto?                → teléfono y correo, pulsables
     3. ¿Qué hijos tiene en el colegio?   → la columna y la ficha
     4. ¿Quién no puede entrar al portal? → indicador, columna y filtro propio

   Lo cuarto es lo que la pantalla vieja escondía en un « · sin usuario» al
   final de una línea gris. En este plantel son 231 de 232 adultos: no es un
   detalle, es la razón por la que nadie autoriza el rostro de su hijo.
   ══════════════════════════════════════════════════════════════════════════ */

const OPCIONES_FALTA = [
  { valor: 'todas', etiqueta: 'Todas las familias' },
  { valor: 'sin-portal', etiqueta: 'Con adultos sin acceso al portal' },
  { valor: 'hijos-sin-tutor', etiqueta: 'Con hijos sin nadie vinculado' },
  { valor: 'sin-tutores', etiqueta: 'Sin ningún adulto' },
  { valor: 'sin-hijos', etiqueta: 'Sin hijos dados de alta' },
] as const;

/** Columnas que se esconden (la primera, primero) cuando la tabla no cabe en su tarjeta: ver `secundarias` en `Tabla`. */
const SECUNDARIAS_CENSO = ['tutores', 'hijosSinTutor', 'conPortal', 'contacto'] as const;
const SECUNDARIAS_ADULTOS = ['hijosVinculados', 'conPortal', 'familiaNombre'] as const;

export function PantallaFamilias() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const avisos = useAviso();
  const {
    criterios,
    busquedaEnVivo,
    escribirBusqueda,
    fijar,
    limpiar,
    hayFiltros,
    fichaId,
    abrirFicha,
    cerrarFicha,
    pagina,
    porPagina,
    fijarPagina,
    vista,
    fijarVista,
    fijarFiltroYVista,
  } = useFiltros();
  const tenantId = yo?.tenantId ?? null;

  /** Cada cifra de arriba abre su lista: pone el filtro, elige la vista y baja a ella. */
  const verLista = (falta: string, laVista: 'familias' | 'adultos') => {
    fijarFiltroYVista(falta, laVista);
    requestAnimationFrame(() => document.getElementById('lista-de-familias')?.scrollIntoView({ block: 'start' }));
  };

  /* ── Dos fuentes, y a propósito ────────────────────────────────────────

     **La página** es lo que se pinta: `/familias?pagina&porPagina&q&sinPortal`.
     138 familias todavía caben de un tirón, pero un colegio de 2,000 alumnos
     no, y el corte tiene que estar hecho antes de que la respuesta salga del
     servidor.

     **El panorama** es el censo entero, y hace dos cosas que la página no
     puede: los indicadores y los filtros que el servidor no sabe aplicar.
     «231 adultos sin cuenta» es una cifra del PLANTEL; calcularla sobre las 25
     familias de la página daría 43, que es una cifra distinta y falsa, y
     mandaría a la secretaria a perseguir un número que no existe.

     Esto es un hueco de la API, no una decisión de diseño: no hay ningún
     endpoint de conteos. `/tenants/:t/resumen` da alumnos y tutores totales y
     nada más —ni cuántos sin portal, ni cuántos sin grupo, ni cuántos hijos sin
     tutor—. Mientras no lo haya, los indicadores exigen la colección entera.
     Va aparte y sin bloquear: la tabla pinta en cuanto llega su página, y los
     indicadores rellenan su hueco después.

     `/alumnos` es lo que permite decir QUIÉN responde por cada niño —las
     relaciones no vienen en `/familias`— y responde 403 a RECEPCION, que sí
     puede ver familias. Por eso su fallo degrada la ficha, no la vacía. */

  const [paginaCenso, setPaginaCenso] = React.useState<{
    total: number;
    lista: FamiliaListada[];
  } | null>(null);
  const [recuento, setRecuento] = React.useState<RecuentoCenso | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [cargandoResumen, setCargandoResumen] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);

  const [nuevaFamilia, setNuevaFamilia] = React.useState(false);
  /* Los diálogos guardan el ID de la familia, no la fila.
     Con la fila guardada, «agregar adulto» dos veces seguidas trabajaba sobre
     la copia con la que se abrió el diálogo la primera vez: el adulto recién
     creado no aparecía y el desplegable de vincular se quedaba corto. */
  const [tutorEnId, setTutorEnId] = React.useState<string | null>(null);
  const [vincularEnId, setVincularEnId] = React.useState<string | null>(null);
  const [renombrarId, setRenombrarId] = React.useState<string | null>(null);

  /* Los diálogos de adulto sí guardan el objeto: un `TutorDelCenso` es un
     derivado que se recalcula en cada recarga, y guardar solo el id obligaría a
     rebuscarlo en dos listas distintas según la vista. Se cierran al terminar,
     así que no llegan a quedarse rancios. */
  const [accesoA, setAccesoA] = React.useState<{ tutor: TutorDelCenso; modo: ModoDeAcceso } | null>(
    null,
  );
  const [editarTutorA, setEditarTutorA] = React.useState<TutorDelCenso | null>(null);
  const [editarVinculoA, setEditarVinculoA] = React.useState<VinculoAEditar | null>(null);

  const cortaElServidor = elServidorPuedePaginar(criterios);

  /* ── Carga ─────────────────────────────────────────────────────────── */

  const cargarPagina = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const r = await listasPaginadas.familias(tenantId, {
        pagina,
        porPagina,
        q: criterios.busqueda.trim() || undefined,
        sinPortal: criterios.falta === 'sin-portal',
        falta: criterios.falta === 'todas' ? undefined : criterios.falta,
      });
      setPaginaCenso({ total: r.total, lista: r.lista });
    } catch (e) {
      setPaginaCenso(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, pagina, porPagina, criterios.falta, criterios.busqueda]);

  const cargarResumen = React.useCallback(async () => {
    if (!tenantId) return;
    setCargandoResumen(true);
    try {
      setRecuento(await gobiernoFamilias.resumen(tenantId));
    } catch {
      setRecuento(null);
    } finally {
      setCargandoResumen(false);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargarPagina();
  }, [cargarPagina]);

  React.useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  /* ── Derivados ─────────────────────────────────────────────────────── */

  /** La página del servidor ya trae vínculos; no hace falta el padrón entero. */
  const deLaPagina = React.useMemo(
    () => aFilas(paginaCenso?.lista ?? []),
    [paginaCenso],
  );
  const filas = deLaPagina;
  const total = paginaCenso?.total ?? 0;
  const recuentoSafe: RecuentoCenso = recuento ?? {
    familias: 0,
    tutores: 0,
    conPortal: 0,
    sinPortal: 0,
    portalDesactivado: 0,
    sinTutores: 0,
    sinHijos: 0,
    hijos: 0,
    hijosSinTutor: 0,
  };

  /* Vista adultos: GET /tutores pagina personas, no familias. */
  const [adultosLista, setAdultosLista] = React.useState<TutorDelCenso[]>([]);
  const [adultosTotal, setAdultosTotal] = React.useState(0);
  const [paginaAdultos, setPaginaAdultos] = React.useState(1);
  const [tickAdultos, setTickAdultos] = React.useState(0);
  const [cargandoAdultos, setCargandoAdultos] = React.useState(false);

  React.useEffect(() => {
    setPaginaAdultos(1);
  }, [criterios.busqueda, criterios.falta]);

  React.useEffect(() => {
    if (vista !== 'adultos' || !tenantId) return;
    let cancelado = false;
    setCargandoAdultos(true);
    void gobiernoFamilias
      .tutores(tenantId, {
        pagina: paginaAdultos,
        porPagina: 50,
        q: criterios.busqueda.trim() || undefined,
        sinPortal: criterios.falta === 'sin-portal',
      })
      .then((r) => {
        if (cancelado) return;
        setAdultosTotal(r.total);
        setAdultosLista(
          r.lista.map((t) => {
            const hijos = t.relaciones.map((rel) => ({
              id: rel.alumno.id,
              nombre: rel.alumno.persona.nombre,
              nivel: rel.alumno.nivel as FilaFamilia['hijos'][number]['nivel'],
              grupo: rel.alumno.grupo?.nombre ?? '',
              activo: rel.alumno.activo,
              tutores: [
                {
                  id: t.id,
                  nombre: t.nombre,
                  parentesco: rel.parentesco,
                  puedeConsentir: rel.puedeConsentir,
                },
              ],
              sinTutor: false,
              sinQuienAutorice: !rel.puedeConsentir,
            }));
            return {
              id: t.id,
              nombre: t.nombre,
              email: t.email,
              telefono: t.telefono,
              conPortal: t.usuario !== null && t.usuario.activo,
              portalDesactivado: t.usuario !== null && !t.usuario.activo,
              hijosVinculados: hijos.length,
              conFacultad: hijos.filter((h) =>
                h.tutores.some((x) => x.id === t.id && x.puedeConsentir),
              ).length,
              familiaId: t.familia.id,
              familiaNombre: t.familia.nombre,
              hijos,
              ultimoAcceso: t.usuario?.ultimoAcceso ?? null,
            } satisfies TutorDelCenso;
          }),
        );
      })
      .catch(() => {
        if (!cancelado) {
          setAdultosLista([]);
          setAdultosTotal(0);
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoAdultos(false);
      });
    return () => {
      cancelado = true;
    };
  }, [vista, tenantId, paginaAdultos, criterios.busqueda, criterios.falta, tickAdultos]);

  const adultos = adultosLista;

  const ficha = React.useMemo(() => {
    if (!fichaId) return null;
    const enPagina = deLaPagina.find((f) => f.id === fichaId);
    if (enPagina) return enPagina;
    // Vista Adultos: la familia no está en la página de censo. Armamos lo que
    // traen los adultos de ESTA página (puede faltar un hermano de cuenta).
    const delAdulto = adultosLista.filter((t) => t.familiaId === fichaId);
    if (delAdulto.length === 0) return null;
    const hijosPorId = new Map<string, HijoDelCenso>();
    for (const t of delAdulto) {
      for (const h of t.hijos) {
        const prev = hijosPorId.get(h.id);
        if (!prev) {
          hijosPorId.set(h.id, h);
          continue;
        }
        const ids = new Set(prev.tutores.map((x) => x.id));
        hijosPorId.set(h.id, {
          ...prev,
          tutores: [...prev.tutores, ...h.tutores.filter((x) => !ids.has(x.id))],
        });
      }
    }
    const hijos = [...hijosPorId.values()];
    return {
      id: fichaId,
      nombre: delAdulto[0].familiaNombre,
      tutores: delAdulto,
      hijos,
      contacto: delAdulto.find((t) => t.conPortal) ?? delAdulto[0] ?? null,
      conPortal: delAdulto.filter((t) => t.conPortal).length,
      sinPortal: delAdulto.filter((t) => !t.conPortal && !t.portalDesactivado).length,
      portalDesactivado: delAdulto.filter((t) => t.portalDesactivado).length,
      sinTutores: false,
      sinHijos: hijos.length === 0,
      hijosSinTutor: hijos.filter((h) => h.sinTutor).length,
      buscable: delAdulto[0].familiaNombre,
    } satisfies FilaFamilia;
  }, [fichaId, deLaPagina, adultosLista]);

  const porId = React.useCallback(
    (id: string | null) => (id ? deLaPagina.find((f) => f.id === id) ?? null : null),
    [deLaPagina],
  );
  const tutorEn = porId(tutorEnId);
  const vincularEn = porId(vincularEnId);
  const renombrar = porId(renombrarId);

  const recargar = React.useCallback(() => {
    void cargarPagina();
    void cargarResumen();
    setTickAdultos((n) => n + 1);
  }, [cargarPagina, cargarResumen]);

  const acciones = useAccionesDeFamilia({ tenantId, onCambio: recargar });

  const sinEntrar = recuentoSafe.sinPortal + recuentoSafe.portalDesactivado;

  /* El diálogo de vínculo necesita el parentesco y la facultad ACTUALES, que
     viven en el hijo y no en el adulto. Si no se encuentra la relación es que
     la lista está rancia —alguien la deshizo desde otra pantalla—, y entonces
     lo correcto es recargar y no abrir un formulario sobre datos que ya no
     existen. */
  function abrirEdicionDeVinculo(tutor: TutorDelCenso, hijo: HijoDelCenso) {
    const r = hijo.tutores.find((x) => x.id === tutor.id);
    if (!r) {
      avisos.aviso(`${tutor.nombre} ya no figura como responsable de ${hijo.nombre}.`);
      recargar();
      return;
    }
    setEditarVinculoA({
      tutor,
      hijo,
      parentesco: r.parentesco,
      puedeConsentir: r.puedeConsentir,
    });
  }

  /* ── Lo que las dos tablas reciben, con identidad estable ─────────────
   *
   * `Tabla` lleva `React.memo` y ya se defiende por dentro de los manejadores
   * escritos en el JSX, pero la comparacion de sus props sigue siendo
   * superficial: un `vacio={{...}}` o un `extra={{...}}` sueltos la obligan a
   * repintarse en cada tecla del buscador. Memoizados, teclear deja de tocar
   * la rejilla hasta que cambia de verdad lo que enseña. */

  const verFamiliaDeAdulto = React.useCallback(
    (t: TutorDelCenso) => abrirFicha(t.familiaId),
    [abrirFicha],
  );
  const verFamilia = React.useCallback((f: FilaFamilia) => abrirFicha(f.id), [abrirFicha]);

  const botonQuitarFiltros = React.useMemo(
    () => (
      <Button startIcon={<FilterAltOffIcon />} onClick={limpiar}>
        Quitar filtros
      </Button>
    ),
    [limpiar],
  );

  const vacioAdultos = React.useMemo(
    () => ({
      titulo:
        criterios.falta === 'sin-portal' ? 'Aquí ya entran todos' : 'Ningún adulto coincide',
      descripcion:
        criterios.falta === 'sin-portal'
          ? 'Ninguno de los adultos que coinciden se ha quedado fuera del portal.'
          : 'Con estos filtros no queda nadie que enseñar.',
      accion: hayFiltros ? botonQuitarFiltros : undefined,
    }),
    [criterios.falta, hayFiltros, botonQuitarFiltros],
  );

  const vacioCenso = React.useMemo(
    () => ({
      titulo: 'Ninguna familia coincide',
      descripcion:
        'Con estos filtros no queda nada que enseñar. Quítalos para ver el censo completo.',
      accion: botonQuitarFiltros,
    }),
    [botonQuitarFiltros],
  );

  const extraAdultos = React.useMemo(
    () => ({
      paginationMode: 'server' as const,
      rowCount: adultosTotal,
      paginationModel: { page: paginaAdultos - 1, pageSize: 50 },
      onPaginationModelChange: (m: { page: number }) => setPaginaAdultos(m.page + 1),
    }),
    [adultosTotal, paginaAdultos],
  );

  /* El paginador de verdad: en modo servidor el DataGrid no recorta nada —ya
     vienen recortadas— y `rowCount` es lo que le dice cuántas páginas dibujar.
     Sin `total` no habría paginador. */
  const extraCenso = React.useMemo(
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

  /* ── Columnas ──────────────────────────────────────────────────────── */

  /* Memoizadas: el DataGrid mira la IDENTIDAD del array de columnas para
     decidir si rehace la rejilla. Sueltas, nacia una nueva en cada render y
     las celdas visibles se repintaban por tecla aunque la lista no cambiara.
     `abrirFicha` es un `useCallback` que solo cambia con la direccion. */
  const columnas: GridColDef<FilaFamilia>[] = React.useMemo(() => [
    {
      field: 'nombre',
      headerName: 'Familia',
      flex: 1.3,
      minWidth: 210,
      display: 'flex',
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography variant="body2" noWrap title={p.row.nombre}>
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'contacto',
      headerName: 'A quién llamar',
      flex: 1.2,
      minWidth: 200,
      display: 'flex',
      valueGetter: (_v, row) => row.contacto?.nombre ?? '',
      renderCell: (p) => {
        const c = p.row.contacto;
        if (!c) {
          return <Chip size="small" color="error" label="Sin adultos" />;
        }
        return (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap title={c.nombre}>
              {c.nombre}
            </Typography>
            {c.telefono && (
              <Typography
                variant="caption"
                sx={{ color: 'var(--ae-texto-suave)', display: 'inline-flex', gap: 0.5 }}
              >
                <PhoneIcon fontSize="inherit" /> {c.telefono}
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      field: 'tutores',
      headerName: 'Adultos',
      width: 100,
      type: 'number',
      valueGetter: (_v, row) => row.tutores.length,
    },
    {
      field: 'hijos',
      headerName: 'Hijos',
      width: 110,
      type: 'number',
      display: 'flex',
      valueGetter: (_v, row) => row.hijos.length,
      renderCell: (p) =>
        p.row.hijos.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            ninguno
          </Typography>
        ) : (
          <Tooltip title={p.row.hijos.map((h) => h.nombre).join(' · ')}>
            <span className="ae-cifras">{numero(p.row.hijos.length)}</span>
          </Tooltip>
        ),
    },
    {
      field: 'conPortal',
      headerName: 'Acceso al portal',
      width: 180,
      display: 'flex',
      renderCell: (p) => {
        const total = p.row.tutores.length;
        if (total === 0) return <span />;
        if (p.row.conPortal === total) {
          return <Chip size="small" color="success" variant="outlined" label="Todos entran" />;
        }
        return (
          <Tooltip title="Sin acceso no reciben avisos, no autorizan el rostro desde casa y no pueden pagar en línea.">
            <Chip
              size="small"
              color={p.row.conPortal === 0 ? 'warning' : 'default'}
              variant="outlined"
              label={
                p.row.conPortal === 0
                  ? total === 1
                    ? 'Sin acceso'
                    : 'Ninguno entra'
                  : `${p.row.conPortal} de ${total}`
              }
            />
          </Tooltip>
        );
      },
    },
    {
      field: 'hijosSinTutor',
      headerName: 'Pendiente',
      width: 170,
      display: 'flex',
      renderCell: (p) =>
        p.row.hijosSinTutor > 0 ? (
          <Tooltip title="Hay hijos en esta familia a los que no se vinculó ningún adulto.">
            <Chip
              size="small"
              color="error"
              label={
                p.row.hijosSinTutor === 1
                  ? 'Un hijo sin nadie'
                  : `${p.row.hijosSinTutor} hijos sin nadie`
              }
            />
          </Tooltip>
        ) : (
          <span />
        ),
    },
    {
      field: 'ficha',
      headerName: 'Ficha',
      width: 100,
      sortable: false,
      display: 'flex',
      // Botón de verdad: la rejilla no activa filas con el teclado, y sin esto
      // la ficha sería inalcanzable sin ratón.
      renderCell: (p) => (
        <Button size="small" onClick={() => abrirFicha(p.row.id)}>
          Ver
        </Button>
      ),
    },
  ], [abrirFicha]);

  /* ── La misma página, con una fila por adulto ─────────────────────────
     La unidad de trabajo son 231 personas, no 137 familias. Esta tabla es la
     lista de pendientes de la secretaría: nombre, familia, cómo localizarlo y
     el botón encima. */

  /* Los anchos están apretados a propósito: con los de la tabla de familias
     —que suman 1,070— la columna del botón se salía del área de contenido a
     1,280 px y había que descubrir el desplazamiento horizontal para llegar a
     ella. La acción principal de la pantalla no puede estar detrás de un
     scroll que nadie ve. */
  /* Mismo motivo que las de arriba. Aqui las dependencias son dos: el enlace
     a la ficha y el permiso que decide si la ultima columna ofrece «Dar
     acceso» o solo «Ver la familia». `setAccesoA` es un asignador de estado,
     que React garantiza estable. */
  const columnasAdultos: GridColDef<TutorDelCenso>[] = React.useMemo(() => [
    {
      field: 'nombre',
      headerName: 'Adulto',
      flex: 1.2,
      minWidth: 180,
      display: 'flex',
      renderCell: (p) => (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <Iniciales nombre={p.row.nombre} tamano={28} />
          <Typography variant="body2" noWrap title={p.row.nombre}>
            {p.row.nombre}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'familiaNombre',
      headerName: 'Familia',
      flex: 0.9,
      minWidth: 150,
      display: 'flex',
      renderCell: (p) => (
        <Typography variant="body2" noWrap title={p.row.familiaNombre}>
          {p.row.familiaNombre}
        </Typography>
      ),
    },
    {
      field: 'email',
      headerName: 'Con qué correo entra',
      flex: 1.1,
      minWidth: 190,
      display: 'flex',
      renderCell: (p) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap title={p.row.email}>
            {p.row.email}
          </Typography>
          {p.row.telefono && (
            <Typography
              variant="caption"
              sx={{ color: 'var(--ae-texto-suave)', display: 'inline-flex', gap: 0.5 }}
            >
              <PhoneIcon fontSize="inherit" /> {p.row.telefono}
            </Typography>
          )}
        </Box>
      ),
    },
    {
      field: 'hijosVinculados',
      headerName: 'Hijos',
      width: 90,
      display: 'flex',
      renderCell: (p) =>
        p.row.hijosVinculados === 0 ? (
          <Tooltip title="No está vinculado a ningún hijo: si entra al portal, no verá a nadie.">
            <Chip size="small" color="warning" variant="outlined" label="Ninguno" />
          </Tooltip>
        ) : (
          <Tooltip title={p.row.hijos.map((h) => h.nombre).join(' · ')}>
            <span className="ae-cifras">{numero(p.row.hijosVinculados)}</span>
          </Tooltip>
        ),
    },
    {
      field: 'conPortal',
      headerName: 'Acceso',
      width: 130,
      display: 'flex',
      valueGetter: (_v, row) => (row.conPortal ? 2 : row.portalDesactivado ? 1 : 0),
      renderCell: (p) =>
        p.row.conPortal ? (
          <Chip size="small" color="success" variant="outlined" label="Entra" />
        ) : p.row.portalDesactivado ? (
          <Tooltip title="La cuenta existe pero está apagada. Volver a encenderla conserva su historial.">
            <Chip size="small" color="error" variant="outlined" label="Apagada" />
          </Tooltip>
        ) : (
          <Chip size="small" color="warning" variant="outlined" label="Sin cuenta" />
        ),
    },
    {
      field: 'acciones',
      headerName: 'Qué hacer',
      width: 180,
      sortable: false,
      display: 'flex',
      /* `onRowClick` del DataGrid dispara también cuando el clic cae en un
         botón de dentro de la celda: sin frenarlo aquí, «Dar acceso» abría el
         diálogo del portal Y la ficha de la familia encima, y el usuario solo
         veía la ficha. Comprobado en pantalla antes de arreglarlo. */
      renderCell: (p) =>
        !permisos.puedeDarAccesoAlPortal ? (
          <Button size="small" onClick={() => abrirFicha(p.row.familiaId)}>
            Ver la familia
          </Button>
        ) : p.row.conPortal ? (
          <Button
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              setAccesoA({ tutor: p.row, modo: 'reponer' });
            }}
          >
            Reponer contraseña
          </Button>
        ) : (
          <Button
            size="small"
            variant="contained"
            onClick={(e) => {
              e.stopPropagation();
              setAccesoA({ tutor: p.row, modo: 'abrir' });
            }}
          >
            {p.row.portalDesactivado ? 'Volver a dar acceso' : 'Dar acceso'}
          </Button>
        ),
    },
  ], [abrirFicha, permisos.puedeDarAccesoAlPortal]);

  /* ── Puertas cerradas ──────────────────────────────────────────────── */

  if (!permisos.puedeVerFamilias) {
    return (
      <Pagina titulo="Familias">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve el censo de familias"
          descripcion={
            permisos.esTutor
              ? 'El censo del colegio es para el personal del plantel. Lo tuyo está en Familia: ahí ves a tus hijos, sus autorizaciones y sus pagos.'
              : 'El censo lo llevan dirección y las secretarías.'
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

  const censoVacio = !cargando && !hayFiltros && total === 0;
  const permisoDenegado = esProhibido(error);

  /* Ver el censo y modificarlo no es lo mismo: `FamiliasController` deja mirar
     a DOCENTE y a RECEPCION, pero crear familia, alta de adulto y vínculo son
     ADMIN, DIRECTOR y OPERADOR.

     Esto se calculaba aquí a mano con una nota que decía «si algún día se añade
     a `permisos.ts`, esta línea se borra». Ya está: `puedeGestionarFamilias`,
     `puedeDarAccesoAlPortal` y `puedeBorrarTutor` viven en el chasis, con el
     rol exacto de cada `@Roles(...)` al lado. Comprobado contra el servidor:
     DOCENTE y RECEPCION reciben 403 en las once rutas. */
  const puedeGestionar = permisos.puedeGestionarFamilias;

  return (
    <Pagina
      titulo="Familias"
      descripcion="Quién responde por cada niño del plantel, cómo se le localiza y quién puede entrar al portal para autorizar el rostro de su hijo y pagar la colegiatura."
      acciones={
        puedeGestionar ? (
          <Button
            variant="contained"
            startIcon={<GroupAddIcon />}
            onClick={() => setNuevaFamilia(true)}
            disabled={cargando}
          >
            Crear familia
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

      {/* ── El atasco, con su botón ─────────────────────────────────────
          «Sin acceso al portal: 231» en un indicador es una cifra que se mira y
          se olvida. Con el botón al lado es una lista de trabajo: filtra por
          `sinPortal` en el servidor y cambia a la vista de adultos, que es la
          unidad en la que se despacha. */}
      {!cargandoResumen && sinEntrar > 0 && permisos.puedeDarAccesoAlPortal && (
        <Alert
          severity="warning"
          icon={<KeyIcon fontSize="inherit" />}
          /* A 375 px el `action` de MUI se queda a la derecha en una columna
             de 40 px y «Ver la lista» se parte en tres renglones, uno por
             palabra, estirando el aviso media pantalla. Aquí baja debajo del
             texto y ocupa el ancho, que es lo que hace un botón en un móvil. */
          sx={{
            flexWrap: { xs: 'wrap', sm: 'nowrap' },
            // Sin `minWidth: 0` el texto reclama su ancho mínimo, no cabe junto
            // al icono y lo deja solo en un renglón, como una viñeta huérfana.
            '& .MuiAlert-message': { minWidth: 0, flex: 1 },
            '& .MuiAlert-action': {
              width: { xs: '100%', sm: 'auto' },
              // Sin esto el botón se comprime y «Ver la lista» sale en tres
              // renglones, uno por palabra, también a 1,280 px.
              flexShrink: 0,
              pl: { xs: 0, sm: 2 },
              pt: { xs: 1, sm: 0.5 },
              mr: { xs: 0, sm: -1 },
            },
          }}
          action={
            <Button
              color="inherit"
              size="small"
              variant="outlined"
              onClick={() => fijarFiltroYVista('sin-portal', 'adultos')}
            >
              Ver la lista
            </Button>
          }
        >
          <AlertTitle>
            {sinEntrar === 1
              ? 'Un adulto del plantel no puede entrar al portal'
              : `${numero(sinEntrar)} adultos del plantel no pueden entrar al portal`}
          </AlertTitle>
          Mientras no entren, no reciben los avisos del colegio, no autorizan el uso del rostro de
          sus hijos desde casa y no pagan en línea. La cuenta se les abre de una en una desde aquí;
          tú eliges la contraseña y tú se la entregas, porque el colegio no manda ningún correo.
        </Alert>
      )}

      {/* ── Indicadores ─────────────────────────────────────────────── */}
      <FilaKpis>
        {cargandoResumen ? (
          <KpisEsqueleto n={4} />
        ) : (
          <>
            <Kpi
              etiqueta="Familias"
              valor={numero(recuentoSafe.familias)}
              tono="marca"
              icono={<FamilyIcon />}
              ayuda={
                recuentoSafe.sinHijos > 0
                  ? `${numero(recuentoSafe.sinHijos)} todavía sin hijos dados de alta`
                  : 'todas con al menos un hijo en el colegio'
              }
              alPulsar={() => verLista('todas', 'familias')}
              etiquetaEnlace="Ver todas las familias"
            />
            <Kpi
              etiqueta="Adultos responsables"
              valor={numero(recuentoSafe.tutores)}
              icono={<SchoolIcon />}
              ayuda={
                recuentoSafe.familias > 0
                  ? `${(recuentoSafe.tutores / recuentoSafe.familias).toFixed(1)} por familia de media`
                  : 'sin familias todavía'
              }
              alPulsar={() => verLista('todas', 'adultos')}
              etiquetaEnlace="Ver a los adultos responsables"
            />
            <Kpi
              etiqueta="Sin acceso al portal"
              valor={numero(recuentoSafe.sinPortal)}
              tono={recuentoSafe.sinPortal > 0 ? 'aviso' : 'exito'}
              icono={<KeyIcon />}
              ayuda={
                recuentoSafe.sinPortal === 0
                  ? `los ${numero(recuentoSafe.tutores)} adultos pueden entrar`
                  : `de ${numero(recuentoSafe.tutores)} adultos${recuentoSafe.portalDesactivado > 0 ? ` · ${numero(recuentoSafe.portalDesactivado)} desactivados aparte` : ''}`
              }
              alPulsar={() => verLista('sin-portal', 'adultos')}
              etiquetaEnlace="Ver a los que no pueden entrar"
              detalle="Sin acceso al portal, un adulto no recibe los avisos del colegio, no puede autorizar el uso del rostro de su hijo desde casa y no puede pagar en línea. Es el atasco que deja los consentimientos sin firmar."
            />
            <Kpi
              etiqueta="Hijos sin nadie vinculado"
              valor={numero(recuentoSafe.hijosSinTutor)}
              tono={recuentoSafe.hijosSinTutor > 0 ? 'peligro' : 'exito'}
              icono={<FamilyIcon />}
              ayuda={
                recuentoSafe.hijosSinTutor === 0
                  ? `los ${numero(recuentoSafe.hijos)} hijos tienen a alguien vinculado`
                  : `de ${numero(recuentoSafe.hijos)} hijos en el colegio`
              }
              alPulsar={() => verLista('hijos-sin-tutor', 'familias')}
              etiquetaEnlace="Ver las familias con hijos sin nadie vinculado"
              detalle="Estar en la misma familia no basta: la relación tutor–alumno es la que dice a quién llama la caseta y quién puede autorizar el uso del rostro del menor."
            />
          </>
        )}
      </FilaKpis>

      {/* ── Filtros ─────────────────────────────────────────────────── */}
      <Card
        component="search"
        id="lista-de-familias"
        aria-label="Buscador de familias"
        sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)' }}
      >
        <CardContent>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            <TextField
              size="small"
              label="Buscar familia, adulto, alumno, correo o teléfono"
              fullWidth
              value={busquedaEnVivo}
              onChange={(e) => escribirBusqueda(e.target.value)}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1 }} /> }}
              helperText="Sin acentos también encuentra: «gomez» da con Gómez."
            />
            <TextField
              select
              size="small"
              label="Qué falta"
              fullWidth
              value={criterios.falta}
              onChange={(e) => fijar({ falta: e.target.value })}
              helperText="Las listas de trabajo de la secretaría."
            >
              {OPCIONES_FALTA.map((o) => (
                <MenuItem key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Stack
            direction="row"
            spacing={1}
            sx={{ mt: 2, flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
          >
            <ToggleButtonGroup
              size="small"
              exclusive
              value={vista}
              onChange={(_, v) => v && fijarVista(v)}
              aria-label="Cómo se listan los resultados"
            >
              <ToggleButton value="familias" aria-label="Una fila por familia">
                Por familia
              </ToggleButton>
              <ToggleButton value="adultos" aria-label="Una fila por adulto">
                Por adulto
              </ToggleButton>
            </ToggleButtonGroup>

            {hayFiltros && (
              <>
                <Button size="small" startIcon={<FilterAltOffIcon />} onClick={limpiar}>
                  Quitar filtros
                </Button>
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${numero(total)} ${total === 1 ? 'familia' : 'familias'}${
                    cargandoResumen ? '' : ` de ${numero(recuentoSafe.familias)}`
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
                  : 'Este filtro se calcula en el navegador: hace falta el censo completo.'}
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* ── La tabla ────────────────────────────────────────────────── */}
      {cargando ? (
        <Cargando etiqueta="Cargando el censo de familias…" alto={320} />
      ) : censoVacio && !error ? (
        <EstadoVacio
          icono={<FamilyIcon />}
          titulo="Todavía no hay ninguna familia"
          descripcion="El plantel se construye de arriba abajo: primero la familia, después los adultos que responden por ella —que reciben su acceso al portal en el mismo paso— y por último los hijos. Hasta que exista una familia no se puede dar de alta a ningún alumno."
          accion={
            puedeGestionar ? (
              <Button
                variant="contained"
                startIcon={<GroupAddIcon />}
                onClick={() => setNuevaFamilia(true)}
              >
                Crear la primera familia
              </Button>
            ) : undefined
          }
        />
      ) : vista === 'adultos' ? (
        <Seccion
          titulo="Adultos"
          /* La cifra lleva su ámbito pegado. Los adultos salen de las familias
             de ESTA página, así que «43 adultos» sin decir de dónde se leería
             como «43 en el plantel», que son 232. */
          descripcion={
            cargandoAdultos
              ? 'Cargando adultos…'
              : `${numero(adultos.length)} en esta página · ${numero(adultosTotal)} en el plantel${
                  criterios.falta === 'sin-portal' ? ' · solo los que hoy no pueden entrar' : ''
                }`
          }
        >
          <Tabla
            filas={adultos}
            columnas={columnasAdultos}
            cargando={cargandoAdultos}
            idFila={(t) => t.id}
            etiqueta="Adultos responsables y su acceso al portal"
            porPagina={50}
            onClicFila={verFamiliaDeAdulto}
            vacio={vacioAdultos}
            extra={extraAdultos}
            secundarias={SECUNDARIAS_ADULTOS}
          />
        </Seccion>
      ) : (
        <Seccion
          titulo="Censo"
          // Los hijos se cuentan sobre la SELECCIÓN, no sobre el plantel: con
          // un filtro puesto, «1 de 138 familias · 202 hijos» mezcla dos
          // ámbitos en la misma frase y no se sabe a cuál pertenece cada cifra.
          /* «139 familias de 139» es ruido: el «de N» solo se escribe cuando
             hay un recorte que explicar. */
          descripcion={`${numero(total)} ${total === 1 ? 'familia' : 'familias'}${
            cargandoResumen || total === recuentoSafe.familias
              ? ''
              : ` de ${numero(recuentoSafe.familias)}`
          } · ${numero(filas.reduce((s, f) => s + f.hijos.length, 0))} hijos en esta página`}
        >
          <Tabla
            filas={filas}
            columnas={columnas}
            etiqueta="Censo de familias del plantel"
            porPagina={porPagina}
            onClicFila={verFamilia}
            vacio={vacioCenso}
            extra={extraCenso}
            secundarias={SECUNDARIAS_CENSO}
          />
        </Seccion>
      )}

      {/* ── Ficha y formularios ─────────────────────────────────────── */}
      <FichaDeFamilia
        familia={ficha}
        puedeGestionar={puedeGestionar}
        puedeDarPortal={permisos.puedeDarAccesoAlPortal}
        puedeBorrar={permisos.puedeBorrarTutor}
        hayPadron={true}
        conflicto={acciones.conflicto}
        onCerrar={() => {
          acciones.olvidarConflicto();
          cerrarFicha();
        }}
        acciones={{
          renombrar: () => setRenombrarId(fichaId),
          agregarTutor: () => setTutorEnId(fichaId),
          vincular: () => setVincularEnId(fichaId),
          darAcceso: (t) => setAccesoA({ tutor: t, modo: 'abrir' }),
          reponer: (t) => setAccesoA({ tutor: t, modo: 'reponer' }),
          revocar: (t) => void acciones.revocarPortal(t),
          editarTutor: (t) => setEditarTutorA(t),
          borrarTutor: (t) => void acciones.borrarTutor(t),
          editarVinculo: (t, h) => abrirEdicionDeVinculo(t, h),
          desvincular: (t, h) => void acciones.desvincular(t, h),
        }}
      />

      <NuevaFamilia
        abierto={nuevaFamilia}
        tenantId={tenantId}
        onCerrar={() => setNuevaFamilia(false)}
        onCreada={(n) => {
          setNuevaFamilia(false);
          avisos.exito(`${n} ya existe. Ahora agrégale el adulto que responde por ella.`);
          recargar();
        }}
      />

      <NuevoTutor
        familia={tutorEn}
        tenantId={tenantId}
        onCerrar={() => setTutorEnId(null)}
        onCreado={(n) => {
          setTutorEnId(null);
          avisos.exito(`${n} ya puede entrar al portal con el correo que registraste.`);
          recargar();
        }}
      />

      <VincularTutor
        familia={vincularEn}
        tenantId={tenantId}
        onCerrar={() => setVincularEnId(null)}
        onVinculado={(texto) => {
          setVincularEnId(null);
          avisos.exito(texto);
          recargar();
        }}
      />

      {/* ── Lo que faltaba: el acceso al portal y las correcciones ───── */}
      <DialogoDeAccesoAlPortal
        tutor={accesoA?.tutor ?? null}
        modo={accesoA?.modo ?? 'abrir'}
        tenantId={tenantId}
        onCerrar={() => setAccesoA(null)}
        onHecho={(texto) => {
          setAccesoA(null);
          avisos.exito(texto);
          recargar();
        }}
      />

      <EditarFamilia
        familia={renombrar}
        tenantId={tenantId}
        onCerrar={() => setRenombrarId(null)}
        onGuardada={(texto) => {
          setRenombrarId(null);
          avisos.exito(texto);
          recargar();
        }}
      />

      <EditarTutor
        tutor={editarTutorA}
        tenantId={tenantId}
        onCerrar={() => setEditarTutorA(null)}
        onGuardado={(texto) => {
          setEditarTutorA(null);
          avisos.exito(texto);
          recargar();
        }}
      />

      <EditarVinculo
        vinculo={editarVinculoA}
        tenantId={tenantId}
        onCerrar={() => setEditarVinculoA(null)}
        onGuardado={(texto) => {
          setEditarVinculoA(null);
          avisos.exito(texto);
          recargar();
        }}
      />
    </Pagina>
  );
}
