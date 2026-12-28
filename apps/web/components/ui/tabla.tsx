'use client';

import * as React from 'react';
import { Box, Card, useMediaQuery } from '@mui/material';
import {
  DataGrid,
  GridToolbarContainer,
  GridToolbarExport,
  GridToolbarQuickFilter,
  type DataGridProps,
  type GridColDef,
  type GridValidRowModel,
} from '@mui/x-data-grid';
import { esES } from '@mui/x-data-grid/locales';
import { useTheme } from '@mui/material/styles';
import { EstadoVacio } from './estado-vacio';
import { TablaMovil } from './tabla-movil';
import { columnasQueSeEsconden } from '../../lib/ajuste-responsivo';

/**
 * Tabla del panel. Envoltorio fino sobre `@mui/x-data-grid`.
 *
 * ── Por qué hacía falta ──
 *
 * Catorce de las dieciséis pantallas apilaban tarjetas como sustituto de una
 * tabla. Funciona con ocho filas; con cuatrocientos alumnos es una lista
 * infinita sin ordenar, sin filtrar y sin poder comparar dos valores de la
 * misma columna. Nadie eligió eso: se eligió no instalar una tabla.
 *
 * ── Qué añade sobre el DataGrid pelado ──
 *
 * - Densidad tomada del tema, no de cada pantalla.
 * - Estado vacío y de carga de verdad, no la fila fantasma por omisión.
 * - Scroll horizontal contenido: en 375 px la tabla se desplaza DENTRO de su
 *   tarjeta, y la página no se tuerce.
 * - Alto automático por número de filas, para no tener que darle un `height`
 *   arbitrario a cada tabla.
 *
 * ── Cuándo NO usarla ──
 *
 * Cuando cada fila es una ficha con acciones distintas (las puertas del panel
 * de acceso, por ejemplo). Una tabla es para comparar filas homogéneas.
 *
 * ```tsx
 * <Tabla
 *   filas={alumnos}
 *   columnas={[
 *     { field: 'nombre', headerName: 'Alumno', flex: 1, minWidth: 180 },
 *     { field: 'nivel', headerName: 'Nivel', width: 130 },
 *   ]}
 *   cargando={cargando}
 *   vacio={{ titulo: 'Sin alumnos', descripcion: 'Todavía no se ha dado de alta a nadie.' }}
 * />
 * ```
 */
export interface PropsTabla<T extends GridValidRowModel> {
  filas: readonly T[];
  columnas: GridColDef<T>[];
  cargando?: boolean;
  /** Qué enseñar cuando no hay filas. Sin esto sale un vacío mudo. */
  vacio?: { titulo: string; descripcion?: React.ReactNode; accion?: React.ReactNode };
  /** Por omisión `row.id`. Pásalo si tus filas no lo traen. */
  idFila?: (fila: T) => string;
  /** Filas por página. 25 es lo cómodo en un portátil de dirección. */
  porPagina?: number;
  /** Alto fijo en px. Sin esto crece con las filas hasta un tope razonable. */
  alto?: number;
  onClicFila?: (fila: T) => void;
  /** Etiqueta para lectores de pantalla. Di QUÉ lista es. */
  etiqueta?: string;
  /** Cualquier cosa del DataGrid que no esté envuelta aquí. */
  extra?: Partial<DataGridProps<T>>;
  /**
   * Buscador rápido sobre las filas cargadas. `true` usa el texto por
   * omisión; una cadena es el placeholder («Buscar alumno o grupo…»). Filtra
   * en el navegador, sobre lo que ya llegó: no sustituye un filtro de API.
   */
  buscar?: boolean | string;
  /**
   * Botón «Exportar CSV». El valor es el nombre del archivo, sin extensión.
   * Sale en UTF-8 con BOM para que Excel en español respete los acentos, y
   * respeta el filtro y el orden que haya en pantalla.
   */
  exportar?: string;
  /**
   * Las columnas que se pueden esconder cuando la tabla no cabe, de la que
   * se va primero a la que se va última (`field`s). Mientras la suma de los
   * anchos mínimos de las visibles pase del ancho de la tarjeta, se esconde
   * la siguiente de la lista: la tabla se ajusta a su caja en vez de
   * desplazarse de lado (capataz, 04-12-2026: un scroll horizontal que nadie
   * pidió es un bloqueo). Las que no estén en la lista nunca se esconden.
   * Lo escondido no se pierde: está en la ficha de cada fila.
   */
  secundarias?: readonly string[];
  /**
   * Columnas que la lista del teléfono no pinta (`TablaMovil` apila TODAS las columnas como «etiqueta: valor» y
   * una fila de ocho renglones mide 280 px: el padrón de 25 alumnos eran once pantallas). Lo que aquí se quita
   * se repite en otra celda o está en la ficha.
   */
  ocultasEnTelefono?: readonly string[];
  /**
   * Cuántas filas se espera que traiga, para el esqueleto mientras carga y aún no hay ninguna. Sin esto el esqueleto
   * son 5 filas y, al llegar 25, todo lo de abajo brinca cientos de píxeles (capataz, 11-12-2026: CLS 0.103 a
   * 2560 px). Si hay datos viejos en pantalla (se está refrescando) no se usa: manda lo que ya hay.
   */
  filasEsperadas?: number;
}

/** Alto de la barra de herramientas, para el cálculo del alto automático. */
const ALTO_BARRA = 60;

/** Barra opcional de la tabla. Fuera del render para que su identidad no cambie. */
function BarraDeTabla(props: object) {
  const { buscar, exportar } = props as { buscar?: boolean | string; exportar?: string };
  return (
    <GridToolbarContainer
      sx={{
        px: 1.5,
        py: 1,
        gap: 1,
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--ae-borde)',
      }}
    >
      {buscar ? (
        <GridToolbarQuickFilter
          placeholder={typeof buscar === 'string' ? buscar : 'Buscar en la lista'}
          // El placeholder se va al escribir: el nombre accesible se queda.
          inputProps={{
            'aria-label': typeof buscar === 'string' ? buscar.replace(/…$/, '') : 'Buscar en la lista',
          }}
          debounceMs={200}
          quickFilterParser={(v) => v.split(/\s+/).filter(Boolean)}
          // Con caja y no solo la raya de abajo: el campo se veía a 1:1 contra el fondo (capataz, 07-12-2026; WCAG 1.4.11).
          sx={{
            flex: '1 1 240px',
            maxWidth: 420,
            pb: 0,
            '& .MuiInputBase-root': {
              border: '1px solid var(--ae-borde-control)',
              borderRadius: 'var(--ae-radio-sm)',
              bgcolor: 'var(--ae-superficie)',
              px: 1,
              '&::before, &::after': { display: 'none' },
              '&.Mui-focused': { borderColor: 'var(--ae-enlace)' },
            },
            '& input': { fontSize: 'var(--ae-texto-sm)', py: 1 },
          }}
        />
      ) : (
        <span />
      )}
      {exportar && (
        <GridToolbarExport
          csvOptions={{ fileName: exportar, utf8WithBom: true }}
          printOptions={{ disableToolbarButton: true }}
          slotProps={{ button: { variant: 'outlined', size: 'small' } }}
        />
      )}
    </GridToolbarContainer>
  );
}

// `standard` es la densidad al tacto: el enlace de la celda mide 44 px y con filas de 52 quedaba a 4 px del
// encabezado (capataz: «objetivos pegados»). 60 deja 8 px arriba y abajo.
const ALTO_FILA = { compact: 40, standard: 60, comfortable: 64 } as const;

/* ── Todo lo que no cambia, fuera del render ───────────────────────────────
 *
 * El DataGrid decide si vuelve a procesar columnas, filas y ranuras comparando
 * **identidades**, no contenido. Un `{...}` o un `[...]` escrito dentro del
 * componente es un objeto nuevo en cada render aunque diga exactamente lo
 * mismo, así que la rejilla entera se daba por cambiada cada vez que el
 * usuario tecleaba una letra en el buscador de la pantalla de arriba.
 *
 * Medido en el padrón con 400 alumnos: escribir «martinez» costaba 3,2 s de
 * tareas largas en el hilo principal, la peor de medio segundo. La mitad de
 * eso era esto.
 *
 * Cada constante de aquí abajo era antes un literal en el JSX. */

const OPCIONES_POR_PAGINA = [10, 25, 50, 100] as const;

/** «Ninguna columna escondida», con identidad fija (ver el bloque de arriba). */
const SIN_OCULTAS: Record<string, boolean> = {};

const TEXTO_ES = esES.components.MuiDataGrid.defaultProps.localeText;

/**
 * El texto de una celda baja de renglón y la fila crece: nada se corta con «…» (capataz, 28-12-2026). Las pantallas
 * escriben `noWrap` en sus celdas; aquí se anula para todas a la vez.
 */
const CELDA_QUE_CRECE = {
  '& .MuiDataGrid-cell': { minHeight: 'inherit', lineHeight: 1.35, paddingBlock: '8px', whiteSpace: 'normal', overflowWrap: 'break-word' },
  // Lo que se pulsa y las etiquetas van enteros en un renglón: «Cobra/r» no es un botón.
  '& .MuiDataGrid-cell .MuiButton-root, & .MuiDataGrid-cell .MuiChip-root': { whiteSpace: 'nowrap', flexShrink: 0 },
  '& .MuiDataGrid-cell .MuiTypography-noWrap': { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', lineHeight: 1.35, minWidth: 0 },
} as const;

const ALTO_AUTOMATICO = () => 'auto' as const;

/** Lo estático del `sx`. El alto, que sí cambia, se mezcla en el render. */
const ESTILO_BASE = {
  border: 'none',
  minWidth: 520,
  '--DataGrid-overlayHeight': '220px',
  '& .MuiDataGrid-columnHeaders': { backgroundColor: 'var(--ae-superficie-hundida)' },
  '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 700 },
  // OJO con el padding de celdas y encabezados: tienen que cambiar JUNTOS. El DataGrid
  // calcula los anchos con su padding; cambiar solo uno corrió las columnas y escondió
  // la última (visto a ojo el 02-12-2026, aunque el capataz subía la nota). Van a 12 px
  // (el de MUI es 10, fuera de la rejilla de 4 px que cuenta el capataz: cada celda
  // aportaba dos medidas de 10) y se revisó a ojo a 820, 1180, 1366 y 1920.
  '& .MuiDataGrid-cell, & .MuiDataGrid-columnHeader': { paddingInline: '12px' },
  '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': {
    outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
    // Hacia dentro: en el borde de la tabla, un anillo hacia fuera se lo come
    // el `overflow` del contenedor de scroll. Se deriva del grosor para que
    // los dos no se puedan desincronizar.
    outlineOffset: 'calc(-1 * var(--ae-foco-grosor))',
  },
  // 4 px arriba y abajo: sin ellos las flechas quedaban a 5 px de los botones de la última fila (mínimo 8).
  '& .MuiDataGrid-footerContainer': { borderTop: '1px solid var(--ae-borde)', paddingBlock: '4px' },
} as const;

const ESTILO_FILA_PULSABLE = { '& .MuiDataGrid-row': { cursor: 'pointer' } } as const;

function TablaBase<T extends GridValidRowModel>({
  filas,
  columnas,
  cargando = false,
  vacio,
  idFila,
  porPagina = 25,
  alto,
  onClicFila,
  etiqueta,
  extra,
  buscar,
  exportar,
  secundarias,
  ocultasEnTelefono,
  filasEsperadas,
}: PropsTabla<T>) {
  const conBarra = Boolean(buscar || exportar);
  const tema = useTheme();
  // En el teléfono, lista de renglones en vez de rejilla que se desliza de lado.
  const telefono = useMediaQuery(tema.breakpoints.down('sm'), { noSsr: true });
  const densidad = tema.densidad === 'comoda' ? 'comfortable' : tema.densidad === 'tactil' ? 'standard' : 'compact';

  // Alto calculado: cabecera + filas visibles + paginador. Evita el clásico
  // `height: 400` que deja media tabla vacía o corta la última fila.
  const altoFila = ALTO_FILA[densidad];
  const esqueleto = filas.length === 0 && filasEsperadas ? filasEsperadas : 5;
  const visibles = Math.min(Math.max(filas.length, cargando ? esqueleto : 1), porPagina);
  /** Sin filas y ya cargada: se pinta el estado vacío solo, sin rejilla. */
  const sinFilas = filas.length === 0 && !cargando;
  const altoAuto = 56 + visibles * altoFila + 60 + (conBarra ? ALTO_BARRA : 0);
  // Con filas a la vista, cada una mide lo que pide su texto. Cargando, el alto se calcula arriba; con `alto` fijo manda ese.
  const filasVariables = Boolean(extra?.getRowHeight) || (filas.length > 0 && alto === undefined);

  /**
   * El nombre accesible de la tabla, puesto donde de verdad cuenta.
   *
   * `<DataGrid aria-label="…">` deja el atributo en `.MuiDataGrid-root`, que es
   * un `div` sin papel; el `role="grid"` lo lleva `.MuiDataGrid-main`, un nivel
   * más adentro. Resultado comprobado en `/asistencia`: la rejilla se anunciaba
   * como «tabla» a secas, sin decir de qué —«Asistencia por grupo del
   * 2026-09-04» se quedaba en el envoltorio, donde no lo lee nadie—.
   *
   * No hay prop que llegue ahí en la versión 7, así que se pone por referencia
   * después de montar. Se vuelve a aplicar si cambia la etiqueta (la de
   * asistencia lleva la fecha dentro y cambia al mover el día).
   */
  const caja = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const rejilla = caja.current?.querySelector('[role="grid"]');
    if (!rejilla) return;
    if (etiqueta) rejilla.setAttribute('aria-label', etiqueta);
    else rejilla.removeAttribute('aria-label');
  }, [etiqueta, sinFilas]);

  /**
   * Cuántas columnas caben.
   *
   * Se mide la caja que contiene a la rejilla (no la ventana: con el menú
   * lateral abierto la tarjeta es 264 px más angosta que la pantalla) y se
   * esconden las `secundarias` de una en una hasta que la suma de los anchos
   * mínimos entre. Los 20 px que se restan son la barra de scroll vertical
   * de la rejilla y su borde: sin ellos, una tabla que «cabe justo» se
   * desplazaba 15 px.
   */
  const [anchoCaja, setAnchoCaja] = React.useState(0);
  const hayAjuste = Boolean(secundarias && secundarias.length > 0);
  const usarLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;
  usarLayoutEffect(() => {
    const el = caja.current;
    if (!hayAjuste || !el) return;
    const medir = () => setAnchoCaja((antes) => (antes === el.clientWidth ? antes : el.clientWidth));
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [hayAjuste, telefono, sinFilas]);

  const visibilidad = React.useMemo(() => {
    if (!secundarias || secundarias.length === 0) return SIN_OCULTAS;
    const fuera = columnasQueSeEsconden(columnas, secundarias, anchoCaja);
    return fuera.length > 0 ? Object.fromEntries(fuera.map((campo) => [campo, false])) : SIN_OCULTAS;
  }, [secundarias, columnas, anchoCaja]);

  /**
   * Alinea verticalmente las celdas pintadas a mano.
   *
   * En MUI X v7 una columna con `renderCell` deja de centrar su contenido si
   * no se le pide `display: 'flex'`: el texto plano queda centrado y la
   * etiqueta de al lado, pegada arriba. En la misma fila se nota el escalón, y
   * pasaba en cobranza, usuarios y acceso a la vez.
   *
   * Se corrige aquí y no columna por columna porque es un detalle del motor de
   * la tabla, no una decisión de cada pantalla. Quien quiera otra cosa —una
   * celda de dos líneas alineada arriba— lo declara y esto lo respeta.
   */
  const columnasAlineadas = React.useMemo(
    () =>
      columnas.map((c) => {
        if (c.renderCell) return c.display === undefined ? { ...c, display: 'flex' as const } : c;
        if (c.type === 'actions' || c.type === 'boolean') return c;
        // Texto plano: baja de renglón dentro de su celda, sin montarse en la vecina, y centrado como las demás
        // (sin `flex` quedaba 6 px más arriba que los botones de su fila; capataz, 28-12-2026).
        return {
          ...c,
          display: 'flex' as const,
          renderCell: (p: { formattedValue?: unknown; value?: unknown }) => {
            const v = p.formattedValue ?? p.value;
            const t = v === null || v === undefined ? '' : String(v);
            return (
              <span style={{ display: 'block', minWidth: 0 }}>
                {t}
              </span>
            );
          },
        };
      }),
    [columnas],
  );

  /**
   * El estado vacío, con identidad fija de por vida.
   *
   * ── Por qué por referencia y no por dependencias ──
   *
   * Esto dependía de `vacio.titulo`, `vacio.descripcion` y `vacio.accion`. Los
   * dos primeros son cadenas y se portan bien; **`accion` es un elemento de
   * React**, y las pantallas lo escriben en el JSX:
   *
   *     vacio={{ titulo: '…', accion: <Button …>Quitar filtros</Button> }}
   *
   * Un elemento nuevo en cada render hace que `Vacio` cambie de identidad, que
   * `slots` cambie con él, y que el DataGrid **rehaga la rejilla entera** —no
   * solo la superposición— porque las ranuras son parte de su configuración.
   * Ese era el camino por el que teclear en el buscador repintaba las 225
   * celdas visibles aunque la lista no hubiera cambiado.
   *
   * Con la referencia, `Vacio` se crea una vez y siempre pinta el `vacio` más
   * reciente. La contrapartida honesta: si el texto del vacío cambiase **sin**
   * que cambie nada más, la superposición no se repintaría sola. En la
   * práctica no pasa —el vacío solo se ve cuando no hay filas, y cualquier
   * cosa que cambie ese texto cambia también los filtros o las filas, que sí
   * repintan—. A cambio, las diez pantallas con tabla dejan de pagar el
   * repintado completo por cada tecla, sin tener que tocar ninguna.
   */
  const vacioRef = React.useRef(vacio);
  vacioRef.current = vacio;

  const Vacio = React.useCallback(() => {
    const v = vacioRef.current;
    return (
      <EstadoVacio
        enTarjeta={false}
        titulo={v?.titulo ?? 'Sin resultados'}
        descripcion={v?.descripcion}
        accion={v?.accion}
      />
    );
  }, []);

  /* ── Las cinco identidades que el DataGrid vigila ─────────────────────
   *
   * `slots`, `getRowId`, `initialState`, `sx` y los dos manejadores se
   * escribían en el JSX. Cada uno nacía nuevo en cada render y la rejilla
   * rehacía el trabajo que cuelga de él: reconstruir las ranuras, recalcular
   * el identificador de cada fila, volver a serializar los estilos con
   * emotion. Con las filas de una página es poco; con el buscador delante,
   * una vez por tecla. */

  /* Mismo motivo que arriba: `onClicFila={(f) => setFicha(f)}` es una función
     nueva en cada render. Lo que ve el DataGrid ya no cambia; la función real
     se lee por referencia en el momento del clic. Solo importa si HAY
     manejador o no, que es lo que decide si las filas son pulsables. */
  const clicRef = React.useRef(onClicFila);
  clicRef.current = onClicFila;
  const hayClic = Boolean(onClicFila);

  const ranuras = React.useMemo(
    () =>
      conBarra
        ? { noRowsOverlay: Vacio, noResultsOverlay: Vacio, toolbar: BarraDeTabla }
        : { noRowsOverlay: Vacio, noResultsOverlay: Vacio },
    [Vacio, conBarra],
  );
  const propsRanuras = React.useMemo(
    () => (conBarra ? { toolbar: { buscar, exportar } as never } : undefined),
    [conBarra, buscar, exportar],
  );

  // `idFila` viene de la pantalla y puede ser una función nueva cada vez; lo
  // que aquí se estabiliza es lo que ve el DataGrid.
  const idFilaRef = React.useRef(idFila);
  React.useEffect(() => {
    idFilaRef.current = idFila;
  });
  const dameId = React.useMemo(
    () => (idFila ? (f: GridValidRowModel) => idFilaRef.current!(f as T) : undefined),
    // Solo importa si HAY función o no, no cuál es: la de dentro se lee por
    // referencia. Así cambiar de pantalla no reinicia el cálculo de ids.
    [Boolean(idFila)],
  );

  const estadoInicial = React.useMemo(
    () => ({ pagination: { paginationModel: { pageSize: porPagina, page: 0 } } }),
    [porPagina],
  );

  const estilo = React.useMemo(
    () => ({
      ...ESTILO_BASE,
      ...CELDA_QUE_CRECE,
      '& .MuiDataGrid-row': { minHeight: `${altoFila}px !important` },
      // Al tacto, el selector de «filas por página» medía 32 px (capataz).
      '@media (pointer: coarse)': {
        '& .MuiTablePagination-input .MuiSelect-select.MuiTablePagination-select': {
          lineHeight: '44px',
          paddingTop: 0,
          paddingBottom: 0,
        },
      },
      // Con filas de alto variable (`getRowHeight`), la tabla mide lo que midan sus filas.
      height: filasVariables ? 'auto' : (alto ?? altoAuto),
      ...(hayClic ? ESTILO_FILA_PULSABLE : null),
    }),
    [alto, altoAuto, altoFila, hayClic, filasVariables],
  );

  const alPulsarFila = React.useMemo(
    () => (hayClic ? (p: { row: GridValidRowModel }) => clicRef.current!(p.row as T) : undefined),
    [hayClic],
  );

  const alTeclearEnCelda = React.useMemo(
    () =>
      hayClic
        ? (parametros: { row: GridValidRowModel }, evento: React.KeyboardEvent) => {
            if (evento.key !== 'Enter' && evento.key !== ' ') return;
            const destino = evento.target as HTMLElement;
            // No dispares dos veces si la tecla venía de un control de dentro
            // de la celda —un botón o un enlace en una columna de acciones—.
            if (destino.closest('button, a, input, select, textarea')) return;
            // El espacio desplaza la página si se deja pasar.
            evento.preventDefault();
            clicRef.current!(parametros.row as T);
          }
        : undefined,
    [hayClic],
  );

  if (telefono) {
    return (
      <TablaMovil<T>
        filas={filas}
        columnas={ocultasEnTelefono ? columnas.filter((c) => !ocultasEnTelefono.includes(c.field)) : columnas}
        cargando={cargando}
        vacio={vacio}
        idFila={idFila}
        porPagina={Math.min(porPagina, 25)}
        onClicFila={onClicFila}
        etiqueta={etiqueta}
        buscar={buscar}
      />
    );
  }

  // Sin filas no hay rejilla: el botón del estado vacío dentro de `role="grid"` es un hijo no permitido (axe).
  if (sinFilas) {
    return (
      <Card component="section" aria-label={etiqueta}>
        <EstadoVacio
          enTarjeta={false}
          titulo={vacio?.titulo ?? 'Sin resultados'}
          descripcion={vacio?.descripcion}
          accion={vacio?.accion}
        />
      </Card>
    );
  }

  return (
    <Card>
      {/* El contenedor de scroll es este, no el documento. Es lo que impide
          que en 375 px la página entera se desplace en horizontal. */}
      <Box ref={caja} className="ae-scroll-fino" sx={{ width: '100%', overflowX: 'auto' }}>
        <DataGrid<T>
          rows={filas}
          columns={columnasAlineadas}
          loading={cargando}
          density={densidad}
          rowHeight={densidad === 'standard' ? ALTO_FILA.standard : undefined}
          getRowId={dameId}
          initialState={estadoInicial}
          pageSizeOptions={OPCIONES_POR_PAGINA}
          disableRowSelectionOnClick
          disableColumnMenu
          // Una página son a lo más 100 filas: pintarlas todas evita el hueco
          // en blanco que dejaba la virtualización al desplazar (capataz).
          disableVirtualization
          autoHeight={filasVariables}
          getRowHeight={ALTO_AUTOMATICO}
          getEstimatedRowHeight={() => altoFila}
          onRowClick={alPulsarFila}
          /**
           * La misma acción, con el teclado.
           *
           * `onRowClick` solo dispara con el puntero. Las filas del DataGrid
           * son `div` con `role="row"`, no botones ni enlaces, así que pulsar
           * Intro sobre una celda enfocada no sintetiza ningún clic: en
           * `/asistencia` la pantalla invitaba a «pulsar un grupo para ver su
           * lista» y con teclado no había forma de hacerlo. El único indicio
           * de que la fila hacía algo era el cursor de mano.
           *
           * La lógica está arriba, en `alTeclearEnCelda`, para que el
           * manejador no nazca nuevo en cada render.
           */
          onCellKeyDown={alTeclearEnCelda}
          // El paginador venía en inglés («Rows per page», «1–25 of 194»).
          // Va aquí y no en cada pantalla: lo reportaron dos agentes por
          // separado, que es la señal de que pertenece al primitivo.
          localeText={TEXTO_ES}
          columnVisibilityModel={visibilidad}
          slots={ranuras}
          slotProps={propsRanuras}
          aria-label={etiqueta}
          sx={estilo}
          {...extra}
        />
      </Box>
    </Card>
  );
}

/**
 * La tabla que consumen las pantallas: `TablaBase` con `React.memo` delante.
 *
 * El `as typeof TablaBase` no es un truco para callar al compilador: `memo()`
 * devuelve un tipo que **pierde el parámetro genérico**, y sin el casteo cada
 * pantalla tendría que anotar sus filas a mano o acabaría con `any` en las
 * columnas —que es justo donde el tipado de esta tabla vale para algo—. El
 * comportamiento en tiempo de ejecución es el de `memo`; lo único que se
 * recupera es la firma.
 *
 * Ojo con lo que esto sí y no ahorra: sirve cuando la pantalla de arriba se
 * repinta por algo que no es la tabla. No sirve si la pantalla le pasa un
 * `vacio={{...}}` o un `extra={{...}}` escritos en el JSX, porque son objetos
 * nuevos cada vez y la comparación superficial falla. Por eso el trabajo de
 * verdad está dentro, en las identidades que ve el DataGrid: eso protege a la
 * rejilla aunque la pantalla no colabore.
 */
export const Tabla = React.memo(TablaBase) as typeof TablaBase;

export type { GridColDef };
