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
      <Box className="ae-scroll-fino" sx={{ width: '100%', overflowX: 'auto' }}>
        <DataGrid<T>
          rows={filas}
          columns={columnas}
          loading={cargando}
          density={densidad}
          getRowId={idFila ? (f) => idFila(f as T) : undefined}
          initialState={{ pagination: { paginationModel: { pageSize: porPagina, page: 0 } } }}
          pageSizeOptions={[10, 25, 50, 100]}
          disableRowSelectionOnClick
          disableColumnMenu
          onRowClick={onClicFila ? (p) => onClicFila(p.row as T) : undefined}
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
              outlineOffset: '-3px',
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
