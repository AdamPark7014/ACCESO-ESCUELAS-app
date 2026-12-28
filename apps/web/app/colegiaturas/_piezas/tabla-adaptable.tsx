'use client';

import * as React from 'react';
import {
  Box,
  ButtonBase,
  Divider,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import type { GridValidRowModel } from '@mui/x-data-grid';

import { EstadoVacio, FilasEsqueleto, Tabla, type PropsTabla } from '../../../components/ui';

export interface FilaMovil {
  titulo: React.ReactNode;
  detalle?: React.ReactNode;
  cifra?: React.ReactNode;
  accion?: React.ReactNode;
}

/**
 * En escritorio la tabla de siempre; en el teléfono una lista: el concepto
 * arriba, lo secundario debajo y la cifra a la derecha. Una tabla con scroll
 * de lado en 390 px saca columnas de la pantalla (capataz, 02-12-2026).
 */
export function TablaAdaptable<T extends GridValidRowModel>(
  props: PropsTabla<T> & {
    movil: (fila: T) => FilaMovil;
    /** Hasta qué ancho se pinta como lista (tablas con muchas columnas: 'lg'). */
    listaHasta?: 'sm' | 'md' | 'lg';
  },
) {
  const tema = useTheme();
  const { movil, listaHasta = 'sm', ...tabla } = props;
  const esMovil = useMediaQuery(tema.breakpoints.down(listaHasta));
  if (!esMovil) return <Tabla {...tabla} />;
  if (tabla.cargando) return <FilasEsqueleto n={4} />;
  if (!tabla.filas.length) {
    return (
      <EstadoVacio
        titulo={tabla.vacio?.titulo ?? 'Sin datos'}
        descripcion={tabla.vacio?.descripcion}
      />
    );
  }
  const id = (f: T) => (tabla.idFila ? tabla.idFila(f) : String((f as { id?: unknown }).id));
  return (
    <Paper
      variant="outlined"
      component="ul"
      aria-label={tabla.etiqueta}
      sx={{ listStyle: 'none', m: 0, p: 0 }}
    >
      {tabla.filas.map((f, i) => {
        const m = movil(f);
        // Con botones, la cifra y ellos comprimían el concepto a tres renglones: bajan a su propia línea.
        const tieneAccion = Boolean(m.accion) && !tabla.onClicFila;
        const cuerpo = (
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{ px: 2, py: 1.5, width: '100%', textAlign: 'left' }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={600} sx={{ fontSize: 'var(--ae-texto-sm)' }}>
                {m.titulo}
              </Typography>
              {m.detalle && (
                <Typography
                  component="div"
                  sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}
                >
                  {m.detalle}
                </Typography>
              )}
            </Box>
            {m.cifra && (
              <Typography
                className="ae-cifras"
                sx={{ whiteSpace: 'nowrap', fontSize: 'var(--ae-texto-sm)' }}
              >
                {m.cifra}
              </Typography>
            )}
            {!tieneAccion && m.accion}
          </Stack>
        );
        return (
          <li key={id(f)}>
            {i > 0 && <Divider component="div" />}
            {tabla.onClicFila ? (
              <ButtonBase
                sx={{ width: '100%', minHeight: 56 }}
                onClick={() => tabla.onClicFila!(f)}
              >
                {cuerpo}
              </ButtonBase>
            ) : (
              <>
                {cuerpo}
                {tieneAccion && (
                  <Box sx={{ px: 2, pb: 1.5, '& .MuiStack-root': { gap: 1, flexWrap: 'wrap' } }}>{m.accion}</Box>
                )}
              </>
            )}
          </li>
        );
      })}
    </Paper>
  );
}
