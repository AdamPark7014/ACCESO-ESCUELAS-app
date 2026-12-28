'use client';

import * as React from 'react';
import { Box, Button, Card, InputAdornment, TextField, Typography } from '@mui/material';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import type { GridColDef, GridValidRowModel } from '@mui/x-data-grid';
import { EstadoVacio } from './estado-vacio';

/**
 * La tabla en el teléfono: una lista de filas, no una rejilla que se desliza
 * de lado.
 *
 * El capataz lo marcaba en seis pantallas («carrusel horizontal de 167 % del
 * alto: al bajar se desliza sin querer»), y con razón: en 390 px una tabla de
 * ocho columnas obliga a arrastrar a la derecha para leer cada fila. Aquí cada
 * fila es un renglón con su primer dato como título y el resto en pares
 * «etiqueta: valor», con las mismas celdas que pinta la rejilla
 * (`renderCell`, `valueGetter`, `valueFormatter`).
 */
/**
 * Una fila que se puede tocar entera.
 *
 * Es un botón (`role="button"`, con teclado) SOLO cuando no lleva otros controles dentro. Si la fila ya trae
 * un enlace o un botón en sus celdas (el nombre del alumno, «Ver»), envolverlos en un `role="button"` es el
 * «control interactivo anidado» que axe marca como grave: ahí la fila sigue respondiendo al toque con el
 * puntero y el teclado llega por los controles de adentro. No se usa un velo `<button>` encima de la fila
 * porque tapa su propio texto (capataz: «elementos encimados»).
 */
function FilaTocable({ onAbrir, children }: { onAbrir: () => void; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [conControles, setConControles] = React.useState(false);
  React.useLayoutEffect(() => {
    const hay = !!ref.current?.querySelector('a[href], button, input, select, textarea, [role="button"]');
    setConControles((antes) => (antes === hay ? antes : hay));
  });
  return (
    <Box
      ref={ref}
      role={conControles ? undefined : 'button'}
      tabIndex={conControles ? undefined : 0}
      onClick={(e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
        onAbrir();
      }}
      onKeyDown={
        conControles
          ? undefined
          : (e: React.KeyboardEvent) => {
              if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                e.preventDefault();
                onAbrir();
              }
            }
      }
      sx={{
        width: '100%',
        cursor: 'pointer',
        '&:hover': { backgroundColor: 'var(--ae-superficie-hundida)' },
        '&:focus-visible': {
          outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
          outlineOffset: 'calc(-1 * var(--ae-foco-grosor))',
        },
      }}
    >
      {children}
    </Box>
  );
}

export function TablaMovil<T extends GridValidRowModel>({
  filas,
  columnas,
  cargando,
  vacio,
  idFila,
  porPagina,
  onClicFila,
  etiqueta,
  buscar,
}: {
  filas: readonly T[];
  columnas: GridColDef<T>[];
  cargando: boolean;
  vacio?: { titulo: string; descripcion?: React.ReactNode; accion?: React.ReactNode };
  idFila?: (fila: T) => string;
  porPagina: number;
  onClicFila?: (fila: T) => void;
  etiqueta?: string;
  buscar?: boolean | string;
}) {
  const [cuantas, setCuantas] = React.useState(porPagina);
  const [texto, setTexto] = React.useState('');
  const visiblesCols = React.useMemo(
    () => columnas.filter((c) => c.type !== 'actions' || c.renderCell),
    [columnas],
  );

  const valor = React.useCallback((c: GridColDef<T>, fila: T) => {
    const crudo = (fila as Record<string, unknown>)[c.field];
    const v = c.valueGetter ? (c.valueGetter as (...a: unknown[]) => unknown)(crudo, fila, c, null) : crudo;
    const f = c.valueFormatter ? (c.valueFormatter as (...a: unknown[]) => unknown)(v, fila, c, null) : v;
    return { v, f };
  }, []);

  const celda = React.useCallback(
    (c: GridColDef<T>, fila: T, id: string): React.ReactNode => {
      const { v, f } = valor(c, fila);
      if (c.renderCell) {
        return c.renderCell({
          row: fila,
          value: v,
          formattedValue: f,
          field: c.field,
          id,
          colDef: c,
          hasFocus: false,
          tabIndex: -1,
          rowNode: { id, type: 'leaf', depth: 0, parent: null, groupingKey: null },
          cellMode: 'view',
        } as never);
      }
      if (f === null || f === undefined || f === '') return '—';
      if (typeof f === 'boolean') return f ? 'Sí' : 'No';
      if (f instanceof Date) return f.toLocaleDateString('es-MX');
      return String(f);
    },
    [valor],
  );

  const filtradas = React.useMemo(() => {
    const q = texto.trim().toLowerCase();
    if (!q) return filas;
    const palabras = q.split(/\s+/);
    return filas.filter((fila) => {
      const hay = visiblesCols
        .map((c) => {
          const { f } = valor(c, fila);
          return typeof f === 'string' || typeof f === 'number' ? String(f) : '';
        })
        .join(' ')
        .toLowerCase();
      return palabras.every((p) => hay.includes(p));
    });
  }, [filas, texto, visiblesCols, valor]);

  const idDe = (fila: T, i: number) =>
    idFila ? idFila(fila) : String((fila as { id?: unknown }).id ?? i);
  const [titulo, ...resto] = visiblesCols;
  const mostradas = filtradas.slice(0, cuantas);

  return (
    <Card component="section" aria-label={etiqueta} sx={{ minWidth: 0, maxWidth: '100%' }}>
      {buscar && (
        <Box sx={{ p: 1.5, borderBottom: '1px solid var(--ae-borde)' }}>
          <TextField
            fullWidth
            size="small"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={typeof buscar === 'string' ? buscar : 'Buscar en la lista'}
            inputProps={{ 'aria-label': typeof buscar === 'string' ? buscar.replace(/…$/, '') : 'Buscar en la lista' }}
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          />
        </Box>
      )}
      {cargando && filas.length === 0 ? (
        <Box sx={{ p: 2 }} role="status">
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>Cargando…</Typography>
        </Box>
      ) : mostradas.length === 0 ? (
        <EstadoVacio enTarjeta={false} titulo={vacio?.titulo ?? 'Sin resultados'} descripcion={vacio?.descripcion} accion={vacio?.accion} />
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {mostradas.map((fila, i) => {
            const id = idDe(fila, i);
            const cuerpo = (
              <Box sx={{ width: '100%', textAlign: 'left', px: 2, py: 1.5 }}>
                {titulo && (
                  <Box sx={{ fontWeight: 600, fontSize: 'var(--ae-texto-md, 1rem)', mb: resto.length ? 0.75 : 0, overflowWrap: 'anywhere', '& .MuiTypography-noWrap': { whiteSpace: 'normal', overflow: 'visible' } }}>
                    {celda(titulo, fila, id)}
                  </Box>
                )}
                {resto.length > 0 && (
                  <Box
                    component="dl"
                    sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(96px, max-content) minmax(0, 1fr)', columnGap: 1.5, rowGap: 0.5, alignItems: 'center' }}
                  >
                    {resto.map((c) => (
                      <React.Fragment key={c.field}>
                        <Box component="dt" sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                          {c.headerName ?? c.field}
                        </Box>
                        <Box component="dd" sx={{ m: 0, fontSize: 'var(--ae-texto-sm)', minWidth: 0, overflowWrap: 'anywhere', '& .MuiTypography-noWrap': { whiteSpace: 'normal', overflow: 'visible' }, // Los botones conservan su ancho mínimo (44 px al tacto): con `min-width: 0` se encogían y se encimaban unos con otros.
                          '& *:not(.MuiButtonBase-root)': { maxWidth: '100%', minWidth: 0 }, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                          {celda(c, fila, id)}
                        </Box>
                      </React.Fragment>
                    ))}
                  </Box>
                )}
              </Box>
            );
            return (
              <Box component="li" key={id} sx={{ borderTop: i ? '1px solid var(--ae-borde)' : 'none' }}>
                {onClicFila ? (
                  <FilaTocable onAbrir={() => onClicFila(fila)}>{cuerpo}</FilaTocable>
                ) : (
                  cuerpo
                )}
              </Box>
            );
          })}
        </Box>
      )}
      {filtradas.length > cuantas && (
        <Box sx={{ p: 1.5, borderTop: '1px solid var(--ae-borde)' }}>
          <Button fullWidth variant="outlined" onClick={() => setCuantas((n) => n + porPagina)}>
            Mostrar {Math.min(porPagina, filtradas.length - cuantas)} más de {filtradas.length - cuantas}
          </Button>
        </Box>
      )}
    </Card>
  );
}
