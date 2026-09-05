'use client';

import * as React from 'react';
import { Box, Card } from '@mui/material';
import { DataGrid, type DataGridProps, type GridColDef, type GridValidRowModel } from '@mui/x-data-grid';
import { esES } from '@mui/x-data-grid/locales';
import { useTheme } from '@mui/material/styles';
import { EstadoVacio } from './estado-vacio';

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
}

const ALTO_FILA = { compact: 40, standard: 52, comfortable: 64 } as const;

export function Tabla<T extends GridValidRowModel>({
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
}: PropsTabla<T>) {
  const tema = useTheme();
  const densidad = tema.densidad === 'comoda' ? 'comfortable' : tema.densidad === 'tactil' ? 'standard' : 'compact';

  // Alto calculado: cabecera + filas visibles + paginador. Evita el clásico
  // `height: 400` que deja media tabla vacía o corta la última fila.
  const altoFila = ALTO_FILA[densidad];
  const visibles = Math.min(Math.max(filas.length, cargando ? 5 : 1), porPagina);
  const altoAuto = 56 + visibles * altoFila + 52;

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
  }, [etiqueta]);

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
      columnas.map((c) =>
        c.renderCell && c.display === undefined ? { ...c, display: 'flex' as const } : c,
      ),
    [columnas],
  );

  const Vacio = React.useCallback(
    () => (
      <EstadoVacio
        enTarjeta={false}
        titulo={vacio?.titulo ?? 'Sin resultados'}
        descripcion={vacio?.descripcion}
        accion={vacio?.accion}
      />
    ),
    [vacio?.titulo, vacio?.descripcion, vacio?.accion],
  );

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
          getRowId={idFila ? (f) => idFila(f as T) : undefined}
          initialState={{ pagination: { paginationModel: { pageSize: porPagina, page: 0 } } }}
          pageSizeOptions={[10, 25, 50, 100]}
          disableRowSelectionOnClick
          disableColumnMenu
          onRowClick={onClicFila ? (p) => onClicFila(p.row as T) : undefined}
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
           * Se escucha en la celda porque es lo que de verdad recibe el foco
           * en la rejilla. Se comprueba que la tecla no venga de un control de
           * dentro de la celda —un botón o un enlace en una columna de
           * acciones— para no disparar las dos cosas a la vez.
           */
          onCellKeyDown={
            onClicFila
              ? (parametros, evento) => {
                  if (evento.key !== 'Enter' && evento.key !== ' ') return;
                  const destino = evento.target as HTMLElement;
                  if (destino.closest('button, a, input, select, textarea')) return;
                  // El espacio desplaza la página si se deja pasar.
                  evento.preventDefault();
                  onClicFila(parametros.row as T);
                }
              : undefined
          }
          // El paginador venía en inglés («Rows per page», «1–25 of 194»).
          // Va aquí y no en cada pantalla: lo reportaron dos agentes por
          // separado, que es la señal de que pertenece al primitivo.
          localeText={esES.components.MuiDataGrid.defaultProps.localeText}
          slots={{ noRowsOverlay: Vacio, noResultsOverlay: Vacio }}
          aria-label={etiqueta}
          sx={{
            border: 'none',
            minWidth: 520,
            height: alto ?? altoAuto,
            '--DataGrid-overlayHeight': '220px',
            '& .MuiDataGrid-columnHeaders': { backgroundColor: 'var(--ae-superficie-hundida)' },
            '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 700 },
            '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': {
              outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
              // Hacia dentro: en el borde de la tabla, un anillo hacia fuera
              // se lo come el `overflow` del contenedor de scroll. Se deriva
              // del grosor para que los dos no se puedan desincronizar.
              outlineOffset: 'calc(-1 * var(--ae-foco-grosor))',
            },
            '& .MuiDataGrid-row': onClicFila ? { cursor: 'pointer' } : undefined,
            '& .MuiDataGrid-footerContainer': { borderTop: '1px solid var(--ae-borde)' },
          }}
          {...extra}
        />
      </Box>
    </Card>
  );
}

export type { GridColDef };
