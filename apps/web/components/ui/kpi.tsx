'use client';

import * as React from 'react';
import { Box, Card, CardActionArea, CardContent, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import Link from 'next/link';
import ArrowIcon from '@mui/icons-material/ArrowForwardOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import type { Modulo } from '@escuela/diseno';
import { kpisPorFila } from '../../lib/ajuste-responsivo';
import { IconoModulo } from './icono-modulo';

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
  /**
   * De qué módulo es el número. Con él, el icono va a color sobre su cuadro tintado (el mismo del menú) en lugar de
   * gris: la portada se recorre por color antes que por lectura.
   */
  modulo?: Modulo;
  /** Explicación larga, la del icono de interrogación. Para reglas de negocio. */
  detalle?: string;
  cargando?: boolean;
  /**
   * A dónde lleva el número. Un «194 faltaron hoy» que no se puede pulsar
   * obliga a buscar la lista en el menú; con `href` la tarjeta entera es el
   * enlace y el director llega a los nombres en un toque.
   */
  href?: string;
  /**
   * Lo mismo que `href`, para cuando el destino no es una dirección sino un cambio en esta misma pantalla (abrir una
   * pestaña, mostrar una lista). La tarjeta se vuelve un botón; sin `href`, `alPulsar` manda.
   */
  alPulsar?: () => void;
  /** Texto del enlace para el lector de pantalla. Por omisión: «Ver detalle». */
  etiquetaEnlace?: string;
}

/* ── El enlace de la tarjeta ─────────────────────────────────────────────
 *
 * Desde 600 px es una línea con texto («Ver la asistencia →») bajo el ayuda. En el
 * teléfono el indicador es un renglón de lista (boceto aprobado, 04-12-2026) y el
 * enlace es la columna de la derecha, de 44 px de ancho y todo el alto de la tarjeta,
 * con solo la flecha a la vista: es un objetivo táctil de sobra, y el texto queda para
 * el lector de pantalla. En los dos casos la tarjeta entera responde al toque por el
 * `::after`, que NO es un elemento aparte: un velo `<a>` o `<button>` encima del
 * contenido es justo lo que el capataz tacha como «tapado» o «encimado».
 */
const SOLO_LECTOR_XS = {
  position: { xs: 'absolute', sm: 'static' },
  width: { xs: '1px', sm: 'auto' },
  height: { xs: '1px', sm: 'auto' },
  overflow: { xs: 'hidden', sm: 'visible' },
  clip: { xs: 'rect(0 0 0 0)', sm: 'auto' },
  whiteSpace: { xs: 'nowrap', sm: 'normal' },
} as const;

const ESTILO_ENLACE = {
  gridArea: { xs: 'flecha' },
  // Toda la altura de la tarjeta (se come el relleno de arriba y de abajo): un objetivo de 44 × alto.
  m: { xs: '-16px 0 -16px 0', sm: '8px 0 0 0' },
  alignSelf: { xs: 'stretch' },
  // `inline-block` y no `inline-flex` desde 600 px: con flex, una etiqueta que
  // no cabe en media columna partía el texto en dos y dejaba la flecha sola.
  display: { xs: 'flex', sm: 'inline-block' },
  alignItems: { xs: 'center' },
  justifyContent: { xs: 'flex-end' },
  fontSize: 'var(--ae-texto-xs)',
  // Con `alPulsar` el enlace es un <button>: sin esto tomaba la Arial del navegador (capataz, 07-12-2026).
  fontFamily: 'inherit',
  fontWeight: 600,
  color: 'var(--ae-enlace)',
  borderRadius: 'var(--ae-radio-sm)',
  position: 'static',
  '&::after': { content: '""', position: 'absolute', inset: 0, zIndex: 0 },
  '& .MuiCardActionArea-focusHighlight': { display: 'none' },
  '&:hover': { textDecoration: 'underline' },
  // Al tacto el enlace visible mide 44 px de alto (la tarjeta entera también responde).
  '@media (pointer: coarse) and (min-width: 600px)': { minHeight: 44, lineHeight: '44px' },
} as const;

/** Dentro de una tira compacta el indicador no es tarjeta: es una cifra con su rótulo en la misma línea. */
export const TiraCompacta = React.createContext(false);

const EN_CERO = /^\$?0(\.0+)?$/;

export function Kpi(props: PropsKpi) {
  return React.useContext(TiraCompacta) ? <KpiCompacto {...props} /> : <KpiTarjeta {...props} />;
}

/** Un cero no pide nada: la tira solo enseña lo que hay. La lista de abajo se sigue filtrando igual. */
function KpiCompacto({ etiqueta, valor, tono = 'neutro', href, alPulsar, etiquetaEnlace = 'Ver detalle', detalle, cargando }: PropsKpi) {
  if (cargando) return <Box sx={{ px: 2, minHeight: { xs: 60, sm: 48 }, display: 'flex', alignItems: 'center' }}><Skeleton width="70%" /></Box>;
  if (EN_CERO.test(String(valor))) return null;
  const enlace = Boolean(href) || Boolean(alPulsar);
  const cuerpo = (
    <>
      <Box component="span" className="ae-cifras" sx={{ color: COLOR[tono], fontWeight: 700, fontSize: 'var(--ae-texto-base)', whiteSpace: 'nowrap' }}>
        {valor}
      </Box>{' '}
      <Box component="span" sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)', lineHeight: 1.25 }}>
        {etiqueta}
      </Box>
    </>
  );
  const sx = {
    display: 'flex',
    // Teléfono: el rótulo va debajo de la cifra; al lado, «$1,237,825.00» se salía de media tarjeta (capataz).
    flexDirection: { xs: 'column', sm: 'row' },
    alignItems: { xs: 'flex-start', sm: 'center' },
    justifyContent: { xs: 'center', sm: 'flex-start' },
    gap: { xs: 0, sm: 1 },
    px: 2,
    py: 1,
    minHeight: { xs: 60, sm: 48 },
    '&:hover': enlace ? { backgroundColor: 'var(--ae-superficie-hundida)' } : undefined,
    textAlign: 'left',
    fontFamily: 'inherit',
    borderRadius: 0,
  } as const;
  const pieza = !enlace ? (
    <Box sx={sx}>{cuerpo}</Box>
  ) : (
    <CardActionArea
      {...(href ? { component: Link, href } : { component: 'button', type: 'button', onClick: alPulsar })}
      aria-label={`${String(valor)} ${etiqueta}: ${etiquetaEnlace}`}
      sx={sx}
    >
      {cuerpo}
    </CardActionArea>
  );
  return detalle ? <Tooltip title={detalle}>{pieza}</Tooltip> : pieza;
}

function KpiTarjeta({
  etiqueta,
  valor,
  ayuda,
  tono = 'neutro',
  icono,
  modulo,
  detalle,
  cargando = false,
  href,
  alPulsar,
  etiquetaEnlace = 'Ver detalle',
}: PropsKpi) {
  const conEnlace = Boolean(href) || Boolean(alPulsar);
  return (
    <Card
      className="ae-kpi"
      sx={{
        // Sin `height: 100%`: con él la tarjeta deja de estirarse a la altura de su renglón (flex o
        // rejilla) y las de una misma fila quedaban de alturas distintas.
        position: 'relative',
        transition: 'border-color var(--ae-dur-rapida) var(--ae-curva), box-shadow var(--ae-dur-normal) var(--ae-curva)',
        ...(conEnlace && !cargando
          ? { '&:hover': { borderColor: 'var(--ae-borde-fuerte)', boxShadow: 'var(--ae-sombra-md)' } }
          : null),
      }}
    >
      <CardContent
        sx={{
          p: 2,
          '&:last-child': { pb: 2 },
          // Teléfono: una tarjeta por renglón, a todo lo ancho (rótulo, cifra y ayuda en columna) y la flecha en una
          // columna de 44 px a la derecha si lleva a algún lado. Con la cifra al lado del rótulo no cabían
          // «Colegiaturas vencidas» y «$447,000.00» a 360 px: el rótulo quedaba en 18 px. Y la capataz tachaba dos
          // tarjetas con texto una junto a la otra en 158 px: era la web apretada.
          display: { xs: 'grid', sm: 'block' },
          gridTemplateColumns: { xs: conEnlace ? 'minmax(0, 1fr) 44px' : 'minmax(0, 1fr)' },
          gridTemplateAreas: {
            xs: conEnlace ? '"etq flecha" "val flecha" "ayu flecha"' : '"etq" "val" "ayu"',
          },
          columnGap: 2,
          alignItems: 'center',
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          // `gap` y no `spacing`: el margen que `Stack` pone a cada hijo le gana al `m: -10px` del botón de ayuda y su
          // área táctil de 44 px se metía bajo el rótulo (capataz: «elementos encimados»). 12 px en el teléfono: el
          // rótulo cae en la misma columna que el texto de las alertas de abajo (bordes de 64 y 67 px).
          sx={{ gap: { xs: 1.5, sm: 1 }, mb: { xs: 0, sm: 0.5 }, gridArea: { xs: 'etq' }, minWidth: 0 }}
        >
          {icono && modulo && (
            <IconoModulo modulo={modulo} tamano={28}>
              {icono}
            </IconoModulo>
          )}
          {icono && !modulo && (
            <Box sx={{ display: 'flex', width: 24, height: 24, color: COLOR[tono], '& svg': { fontSize: 24 } }} aria-hidden>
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
            // `minWidth: 0` para que el rótulo largo («Colegiaturas vencidas») se parta en dos renglones en vez de
            // empujar el botón de ayuda encima de la cifra.
            sx={{ color: 'var(--ae-texto-suave)', textTransform: 'none', letterSpacing: 0, minWidth: 0 }}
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
                  // En táctil el área sube a 44 px (HIG) sin mover el diseño: crece hacia fuera con margen
                  // negativo, pero HACIA ARRIBA (sobre el relleno de la tarjeta) y a los lados. Antes crecía
                  // 10 px también hacia abajo y se encimaba con la cifra (capataz: «elementos encimados»).
                  // El icono queda abajo del cuadro, a la altura del rótulo.
                  '@media (pointer: coarse)': { minWidth: 44, minHeight: 44, mx: '-10px', mt: '-20px', mb: 0, alignItems: 'flex-end' },
                  '&:hover, &:active': { backgroundColor: 'var(--ae-superficie-hundida)', color: 'var(--ae-texto-suave)' },
                  p: 0,
                  flexShrink: 0,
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
            sx={{
              width: { xs: '35%', sm: '55%' },
              gridArea: { xs: 'val' },
              fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-xl-alto)' },
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          />
        ) : (
          /**
           * La cifra va en Instrument Sans con cifras tabulares, no en Geist Mono (decisión del
           * 04-12-2026). El boceto la dibujaba en mono, pero con datos reales Geist Mono tiene el
           * cero tachado («Ø») —el subconjunto que sirve `next/font` no trae la variante lisa— y los
           * montos («$447,000.00») pesan el doble que el rótulo. La mono se queda donde sí manda
           * la columna: tablas, horas y calificaciones.
           */
          <Typography
            variant="h2"
            component="p"
            className="ae-cifras"
            sx={{
              color: COLOR[tono],
              lineHeight: 'var(--ae-interlinea-apretada)',
              // 24 en pantalla grande (el mismo peldaño del título) y 22 en teléfono: con 28 la cifra era el sexto
              // tamaño de letra de la pantalla (capataz `canon-tamanos`: máximo cinco).
              fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-xl-alto)' },
              fontWeight: 700,
              letterSpacing: '-0.02em',
              // «$447,000.00» partido en dos renglones se lee como dos cifras (capataz).
              whiteSpace: 'nowrap',
              gridArea: { xs: 'val' },
            }}
          >
            {valor}
          </Typography>
        )}

        {ayuda && (
          <Typography
            variant="caption"
            className="ae-kpi-ayuda"
            sx={{
              color: 'var(--ae-texto-suave)',
              display: 'block',
              mt: 0.5,
              gridArea: { xs: 'ayu' },
              // Un renglón reservado desde el esqueleto; en tarjetas angostas, dos (`globals.css`, `.ae-kpi`): la
              // ayuda ocupa dos en 200 px y, sin esto, la cifra al llegar empujaba la página (CLS 0.18).
              minHeight: '1lh',
            }}
          >
            {cargando ? <Skeleton variant="text" width="80%" /> : ayuda}
          </Typography>
        )}

        {conEnlace && !cargando && (
          /**
           * El enlace cubre la tarjeta con un `::after` en vez de envolverla
           * entera en un `<a>`: así el botón de ayuda (`detalle`) sigue siendo
           * un botón propio y no queda anidado dentro de un enlace, que es
           * HTML inválido y confunde al lector de pantalla.
           */
          <CardActionArea
            {...(href ? { component: Link, href } : { component: 'button', type: 'button', onClick: alPulsar })}
            aria-label={`${etiqueta}: ${etiquetaEnlace}`}
            disableRipple
            sx={ESTILO_ENLACE}
          >
            <Box component="span" sx={SOLO_LECTOR_XS}>
              {etiquetaEnlace}
            </Box>
            <ArrowIcon sx={{ fontSize: { xs: 16, sm: 14 }, ml: { xs: 0, sm: 0.5 }, verticalAlign: 'middle', color: { xs: 'var(--ae-texto-tenue)', sm: 'inherit' } }} aria-hidden />
          </CardActionArea>
        )}
        {conEnlace && cargando && (
          // Mientras carga, el mismo renglón del enlace pero invisible: la tarjeta reserva su alto final.
          <Box component="span" aria-hidden sx={{ ...ESTILO_ENLACE, visibility: 'hidden' }}>
            <Box component="span" sx={SOLO_LECTOR_XS}>
              {etiquetaEnlace}
            </Box>
            <ArrowIcon sx={{ fontSize: { xs: 16, sm: 14 }, ml: { xs: 0, sm: 0.5 }, verticalAlign: 'middle' }} />
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Rejilla de indicadores, equilibrada.
 *
 * Una rejilla `auto-fit` dejaba huérfana a la última tarjeta (cinco indicadores en cuatro columnas:
 * cuatro arriba y uno solo abajo; capataz, 04-12-2026). Aquí se mide el ancho que hay y cuántas
 * tarjetas son, y se reparten en renglones iguales: 5 en un portátil son 3 y 2, 7 son 4 y 3. Los
 * renglones usan flex con crecimiento, así que el último se estira y nunca queda un hueco al lado.
 * En el teléfono es una sola columna (renglones de lista, ver `Kpi`).
 */
const useEfectoIsomorfo = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

/** Ancho mínimo de una tarjeta de indicador desde 600 px: lo que cabe «Colegiaturas vencidas» y un monto. */
const ANCHO_MINIMO_KPI = 224;

export function FilaKpis({ children, compacta = false }: { children: React.ReactNode; compacta?: boolean }) {
  if (!compacta) return <RejillaKpis>{children}</RejillaKpis>;
  return (
    <TiraCompacta.Provider value>
      <Card
        sx={{
          display: { xs: 'grid', sm: 'flex' },
          gridTemplateColumns: '1fr 1fr',
          '&:empty': { display: 'none' },
          '& > *': { flex: '1 1 0', width: 'auto', minWidth: 0, boxShadow: '1px 1px 0 var(--ae-borde)' },
          // Impares en el teléfono: el último ocupa el renglón entero.
          '& > :last-child:nth-child(odd)': { gridColumn: { xs: '1 / -1' } },
        }}
      >
        {children}
      </Card>
    </TiraCompacta.Provider>
  );
}

function RejillaKpis({ children }: { children: React.ReactNode }) {
  const caja = React.useRef<HTMLDivElement>(null);
  const [porFila, setPorFila] = React.useState(1);

  const medir = React.useCallback(() => {
    const el = caja.current;
    if (!el) return;
    const n = el.children.length;
    if (n === 0) return;
    const parejo = kpisPorFila(n, el.clientWidth, { minimo: ANCHO_MINIMO_KPI });
    setPorFila((antes) => (antes === parejo ? antes : parejo));
  }, []);

  // Sin lista de dependencias a propósito: cuando cambia el número de hijos, este componente se repinta.
  useEfectoIsomorfo(medir);
  React.useEffect(() => {
    const el = caja.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [medir]);

  return (
    <Box
      ref={caja}
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: { xs: 1, sm: 2 },
        '--kpi-por-fila': porFila,
        '--kpi-hueco': { xs: '8px', sm: '16px' },
        '& > *': {
          flex: '1 1 calc((100% - (var(--kpi-por-fila) - 1) * var(--kpi-hueco)) / var(--kpi-por-fila) - 0.5px)',
          minWidth: 0,
        },
      }}
    >
      {children}
    </Box>
  );
}
