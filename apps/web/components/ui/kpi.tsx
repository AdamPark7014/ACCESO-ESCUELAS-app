'use client';

import * as React from 'react';
import { Box, Card, CardContent, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

/**
 * Un indicador con contexto. Nunca un número desnudo.
 *
 * El panel enseñaba «Alumnos: 412» y nadie sabía si 412 estaba bien. Un
 * número sin unidad, sin fecha y sin comparación no informa: decora. Por eso
 * `ayuda` no es opcional por costumbre —es donde va «de los 430 inscritos» o
 * «marcajes de hoy hasta las 14:20»—, y `tono` colorea solo cuando el valor
 * significa algo por sí mismo.
 *
 * Los tonos de acceso (`permitido`, `denegado`, `retardo`, `silencioso`) salen
 * del semáforo del dominio, no de la marca: siguen siendo verde y rojo aunque
 * el colegio sea morado.
 *
 * ```tsx
 * <Kpi
 *   etiqueta="Cargos pendientes"
 *   valor={38}
 *   ayuda="de 412 emitidos este ciclo"
 *   tono="aviso"
 * />
 * ```
 */
export type TonoKpi =
  | 'neutro'
  | 'marca'
  | 'exito'
  | 'aviso'
  | 'peligro'
  | 'permitido'
  | 'denegado'
  | 'retardo'
  | 'silencioso';

const COLOR: Record<TonoKpi, string> = {
  neutro: 'var(--ae-texto)',
  marca: 'var(--ae-primario-texto)',
  exito: 'var(--ae-exito)',
  aviso: 'var(--ae-aviso)',
  peligro: 'var(--ae-peligro)',
  permitido: 'var(--ae-acceso-permitido)',
  denegado: 'var(--ae-acceso-denegado)',
  retardo: 'var(--ae-acceso-retardo)',
  silencioso: 'var(--ae-acceso-silencioso)',
};

export interface PropsKpi {
  etiqueta: string;
  /** `null` mientras carga; `'—'` cuando el rol no tiene permiso de verlo. */
  valor: React.ReactNode;
  /** La unidad, el denominador o el corte temporal. Esto es lo que hace útil al número. */
  ayuda?: React.ReactNode;
  tono?: TonoKpi;
  icono?: React.ReactNode;
  /** Explicación larga, la del icono de interrogación. Para reglas de negocio. */
  detalle?: string;
  cargando?: boolean;
}

export function Kpi({
  etiqueta,
  valor,
  ayuda,
  tono = 'neutro',
  icono,
  detalle,
  cargando = false,
}: PropsKpi) {
  return (
    <Card>
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
          {icono && (
            <Box sx={{ display: 'flex', color: COLOR[tono] }} aria-hidden>
              {icono}
            </Box>
          )}
          <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }} component="h3">
            {etiqueta}
          </Typography>
          {detalle && (
            <Tooltip title={detalle}>
              {/* tabIndex para que el teclado también llegue a la explicación. */}
              <InfoOutlinedIcon
                tabIndex={0}
                fontSize="inherit"
                sx={{ color: 'var(--ae-texto-tenue)', cursor: 'help' }}
                aria-label={detalle}
              />
            </Tooltip>
          )}
        </Stack>

        {cargando ? (
          <Skeleton variant="text" width="55%" sx={{ fontSize: '2rem' }} />
        ) : (
          <Typography
            variant="h2"
            component="p"
            className="ae-cifras"
            sx={{ color: COLOR[tono], lineHeight: 1.1 }}
          >
            {valor}
          </Typography>
        )}

        {ayuda && (
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block', mt: 0.5 }}>
            {cargando ? <Skeleton variant="text" width="80%" /> : ayuda}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Rejilla de indicadores. Responsiva sin que cada pantalla se invente sus
 * `gridTemplateColumns`: una columna en móvil, dos en tableta, cuatro en
 * escritorio.
 */
export function FilaKpis({ children }: { children: React.ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: {
          xs: '1fr',
          sm: 'repeat(2, minmax(0, 1fr))',
          lg: 'repeat(4, minmax(0, 1fr))',
        },
      }}
    >
      {children}
    </Box>
  );
}
