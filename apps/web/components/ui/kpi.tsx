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
          {/**
           * La etiqueta NO es un encabezado, aunque lo parezca.
           *
           * Era `component="h3"`, y como los indicadores casi siempre van
           * antes de la primera `Seccion` (que es `h2`), toda pantalla con
           * KPIs saltaba de `h1` a `h3`. Se podría haber subido a `h2`, pero
           * eso es peor: al navegar por encabezados —que es como se recorre
           * una página con lector— aparecerían cuatro entradas por tablero
           * que no abren ninguna sección. Un indicador es un dato rotulado,
           * no un apartado. El orden de lectura ya dice «Rostro al día, 146».
           */}
          <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }} component="p">
            {etiqueta}
          </Typography>
          {detalle && (
            /**
             * La explicación larga, alcanzable con el teclado DE VERDAD.
             *
             * Antes esto era `<InfoOutlinedIcon tabIndex={0} aria-label={detalle} />`.
             * La intención era buena y el resultado era el contrario: el
             * `SvgIcon` de MUI se pinta con `aria-hidden="true"` y
             * `focusable="false"` salvo que se le pase `titleAccess`, y el
             * `aria-label` no anula el `aria-hidden`. Quedaba un nodo con
             * `tabindex="0"` **oculto** para el lector: una parada de tabulación
             * muerta —que no anuncia nada— por cada indicador con `detalle`, y
             * el panel pinta cuatro de golpe.
             *
             * Un `<button>` de verdad resuelve las dos mitades: el foco llega y
             * el nombre accesible se anuncia. No hace nada al pulsarlo —la
             * ayuda sale al enfocar y al pasar el ratón—, pero el elemento
             * correcto para «algo enfocable que no navega» es un botón, no un
             * icono con tabindex.
             */
            <Tooltip title={detalle}>
              <Box
                component="button"
                type="button"
                aria-label={detalle}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  // 24 px es el objetivo mínimo de la WCAG 2.5.8. El icono se
                  // queda pequeño; lo que crece es el área que se puede tocar.
                  minWidth: 24,
                  minHeight: 24,
                  p: 0,
                  border: 0,
                  background: 'none',
                  color: 'var(--ae-texto-tenue)',
                  cursor: 'help',
                  borderRadius: 'var(--ae-radio-sm)',
                }}
              >
                <InfoOutlinedIcon fontSize="inherit" aria-hidden />
              </Box>
            </Tooltip>
          )}
        </Stack>

        {cargando ? (
          // El esqueleto mide lo que va a medir la cifra (`variant="h2"`), no
          // un `2rem` a ojo: si no coinciden, el número empuja la tarjeta al
          // llegar y se pierde justo lo que el esqueleto venía a evitar.
          <Skeleton variant="text" width="55%" sx={{ fontSize: 'var(--ae-texto-2xl)' }} />
        ) : (
          <Typography
            variant="h2"
            component="p"
            className="ae-cifras"
            sx={{ color: COLOR[tono], lineHeight: 'var(--ae-interlinea-apretada)' }}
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
