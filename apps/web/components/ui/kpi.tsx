'use client';

import * as React from 'react';
import { Box, Card, CardActionArea, CardContent, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import Link from 'next/link';
import ArrowIcon from '@mui/icons-material/ArrowForwardOutlined';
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
  /**
   * A dónde lleva el número. Un «194 faltaron hoy» que no se puede pulsar
   * obliga a buscar la lista en el menú; con `href` la tarjeta entera es el
   * enlace y el director llega a los nombres en un toque.
   */
  href?: string;
  /** Texto del enlace para el lector de pantalla. Por omisión: «Ver detalle». */
  etiquetaEnlace?: string;
}

export function Kpi({
  etiqueta,
  valor,
  ayuda,
  tono = 'neutro',
  icono,
  detalle,
  cargando = false,
  href,
  etiquetaEnlace = 'Ver detalle',
}: PropsKpi) {
  return (
    <Card
      sx={{
        height: '100%',
        position: 'relative',
        transition: 'border-color var(--ae-dur-rapida) var(--ae-curva), box-shadow var(--ae-dur-normal) var(--ae-curva)',
        ...(href && !cargando
          ? { '&:hover': { borderColor: 'var(--ae-borde-fuerte)', boxShadow: 'var(--ae-sombra-md)' } }
          : null),
      }}
    >
      <CardContent sx={{ p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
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
          {/* Sin mayúsculas forzadas: una etiqueta larga en MAYÚSCULAS se lee peor. */}
          <Typography
            variant="overline"
            sx={{ color: 'var(--ae-texto-suave)', textTransform: 'none', letterSpacing: 0 }}
            component="p"
          >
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
            // En el teléfono no hay «pasar el ratón»: sin `enterTouchDelay` la
            // ayuda pedía mantener el dedo un segundo y nadie lo sabe.
            <Tooltip title={detalle} enterTouchDelay={0} leaveTouchDelay={5000}>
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
                  // En táctil el área sube a 44 px (HIG) sin mover el diseño:
                  // crece hacia fuera con margen negativo.
                  '@media (pointer: coarse)': { minWidth: 44, minHeight: 44, m: '-10px' },
                  '&:hover, &:active': { backgroundColor: 'var(--ae-superficie-hundida)', color: 'var(--ae-texto-suave)' },
                  p: 0,
                  border: 0,
                  background: 'none',
                  color: 'var(--ae-texto-tenue)',
                  cursor: 'help',
                  borderRadius: 'var(--ae-radio-sm)',
                  // Por encima del enlace que cubre la tarjeta.
                  position: 'relative',
                  zIndex: 1,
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
          <Skeleton
            variant="text"
            width="55%"
            sx={{
              fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-2xl)' },
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          />
        ) : (
          <Typography
            variant="h2"
            component="p"
            className="ae-cifras ae-mono"
            sx={{
              color: COLOR[tono],
              lineHeight: 'var(--ae-interlinea-apretada)',
              // En media columna de teléfono, «$30,300.00» a 28 px no cabe.
              fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-2xl)' },
              // La cifra va en Geist Mono (`.ae-mono`), que es ancha: se aprieta como en el boceto.
              letterSpacing: '-0.04em',
              overflowWrap: 'anywhere',
            }}
          >
            {valor}
          </Typography>
        )}

        {ayuda && (
          <Typography variant="caption" className="ae-kpi-ayuda" sx={{ color: 'var(--ae-texto-suave)', display: 'block', mt: 0.5 }}>
            {cargando ? <Skeleton variant="text" width="80%" /> : ayuda}
          </Typography>
        )}

        {href && !cargando && (
          /**
           * El enlace cubre la tarjeta con un `::after` en vez de envolverla
           * entera en un `<a>`: así el botón de ayuda (`detalle`) sigue siendo
           * un botón propio y no queda anidado dentro de un enlace, que es
           * HTML inválido y confunde al lector de pantalla.
           */
          <CardActionArea
            component={Link}
            href={href}
            aria-label={`${etiqueta}: ${etiquetaEnlace}`}
            disableRipple
            sx={{
              mt: 1,
              width: 'auto',
              // `inline-block` y no `inline-flex`: con flex, una etiqueta que
              // no cabe en media columna de teléfono partía el texto en dos y
              // dejaba la flecha sola, flotando a la derecha.
              display: 'inline-block',
              fontSize: 'var(--ae-texto-xs)',
              fontWeight: 600,
              color: 'var(--ae-enlace)',
              borderRadius: 'var(--ae-radio-sm)',
              position: 'static',
              '&::after': { content: '""', position: 'absolute', inset: 0, zIndex: 0 },
              '& .MuiCardActionArea-focusHighlight': { display: 'none' },
              '&:hover': { textDecoration: 'underline' },
              // Al tacto el enlace visible mide 44 px de alto (la tarjeta entera también responde).
              '@media (pointer: coarse)': { minHeight: 44, lineHeight: '44px' },
            }}
          >
            {etiquetaEnlace}
            <ArrowIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} aria-hidden />
          </CardActionArea>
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
        gap: { xs: 1.5, sm: 2 },
        gridTemplateColumns: {
          // Dos por fila también en el teléfono: a una por fila, cinco
          // indicadores medían tres pantallas de alto a 390 px y el director
          // no veía nunca dos números juntos para compararlos.
          xs: 'repeat(2, minmax(0, 1fr))',
          // `auto-fit` y no cuatro fijas: con cinco indicadores la quinta
          // tarjeta caía sola a una segunda fila, que se lee como «aparte».
          // Con un mínimo de 13rem caben cinco en un portátil de 1366 px.
          lg: 'repeat(auto-fit, minmax(13rem, 1fr))',
        },
        // Con un número impar de indicadores en dos columnas, el último ocupa
        // todo el renglón en vez de quedarse solo con un hueco al lado
        // (capataz, 03-12-2026: «tarjeta huérfana»).
        '& > :last-child:nth-of-type(odd)': { gridColumn: { xs: '1 / -1', lg: 'auto' } },
        // En media columna la ayuda casi siempre ocupa dos renglones: se reservan desde el
        // esqueleto para que la cifra al llegar no empuje la página 50 px (CLS 0.14 en el aula).
        '& > :not(:last-child:nth-of-type(odd)) .ae-kpi-ayuda': { minHeight: { xs: '2lh', lg: 0 } },
      }}
    >
      {children}
    </Box>
  );
}
