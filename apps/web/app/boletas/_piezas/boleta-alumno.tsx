'use client';

import * as React from 'react';
import { Box, Card, CardContent, Skeleton, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { SvgIconComponent } from '@mui/icons-material';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import ComputerOutlinedIcon from '@mui/icons-material/ComputerOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import FavoriteBorderOutlinedIcon from '@mui/icons-material/FavoriteBorderOutlined';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import MusicNoteOutlinedIcon from '@mui/icons-material/MusicNoteOutlined';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import SentimentNeutralRoundedIcon from '@mui/icons-material/SentimentNeutralRounded';
import SentimentSatisfiedAltRoundedIcon from '@mui/icons-material/SentimentSatisfiedAltRounded';
import SentimentSatisfiedRoundedIcon from '@mui/icons-material/SentimentSatisfiedRounded';
import SentimentVerySatisfiedRoundedIcon from '@mui/icons-material/SentimentVerySatisfiedRounded';
import SportsSoccerOutlinedIcon from '@mui/icons-material/SportsSoccerOutlined';
import TranslateOutlinedIcon from '@mui/icons-material/TranslateOutlined';
import { ETIQUETA_DE_RESULTADO, type PresentacionDeBoleta, type ResultadoDeMateria } from '@escuela/dominio';

import { EstadoVacio } from '../../../components/ui/estado-vacio';
import { IconoModulo } from '../../../components/ui/icono-modulo';
import { SoloLector } from '../../../components/ui/solo-lector';
import { periodoLegible } from './escala';
import {
  boletaQueSeAbre,
  boletasDelMasNuevoAlMasViejo,
  frasePorMateria,
  materiasParaPintar,
  presentacionDeLaBoleta,
  primerNombre,
  resultadoDeLaBoleta,
  type BoletaDelAlumno,
  type IconoDeMateria,
  type MateriaParaPintar,
} from './boleta-alumno-logica';

/**
 * «Mi boleta» del alumno con cuenta propia, en las dos versiones que no son la hoja de papel (decisión de Adam,
 * 05-12-2026 19:59 UTC: todos los niveles, con una versión visual simple para los más chicos).
 *
 *  · `VISUAL` (preescolar y primaria de 1.º a 3.º): íconos grandes, un color por materia, una carita por
 *    resultado y casi nada de texto. La cifra va chica: es la misma de la boleta, no otra. La letra es la del producto (14 px),
 *    salvo en preescolar, que la lleva más grande (decisión de Adam, 06-12-2026; ver `TarjetaVisual`).
 *  · `CON_COLOR` (primaria de 4.º a 6.º): la calificación de cada materia con el color de su resultado, y lo que
 *    escribió el maestro.
 *
 * De secundaria en adelante el alumno ve la boleta completa de siempre (`page.tsx`), la misma que la familia.
 * Qué versión toca lo decide el dominio (`presentacionDeBoleta`); la API es la autoridad de qué boleta recibe
 * (solo la suya y solo la publicada), esta pieza solo la pinta.
 *
 * El resultado nunca va solo en color: cada uno trae su carita y su palabra («Excelente», «Muy bien», «Bien»,
 * «A reforzar»), y la carita nunca es triste.
 */

const CARAS: Record<ResultadoDeMateria, { Cara: SvgIconComponent; color: string; fondo: string }> = {
  EXCELENTE: { Cara: SentimentVerySatisfiedRoundedIcon, color: 'var(--ae-exito)', fondo: 'var(--ae-exito-fondo)' },
  MUY_BIEN: { Cara: SentimentSatisfiedAltRoundedIcon, color: 'var(--ae-info)', fondo: 'var(--ae-info-fondo)' },
  BIEN: { Cara: SentimentSatisfiedRoundedIcon, color: 'var(--ae-aviso)', fondo: 'var(--ae-aviso-fondo)' },
  A_REFORZAR: { Cara: SentimentNeutralRoundedIcon, color: 'var(--ae-peligro)', fondo: 'var(--ae-peligro-fondo)' },
};

const ICONOS: Record<IconoDeMateria, SvgIconComponent> = {
  calculo: CalculateOutlinedIcon,
  lectura: MenuBookOutlinedIcon,
  idioma: TranslateOutlinedIcon,
  ciencia: ScienceOutlinedIcon,
  sociedad: PublicOutlinedIcon,
  arte: PaletteOutlinedIcon,
  musica: MusicNoteOutlinedIcon,
  deporte: SportsSoccerOutlinedIcon,
  computo: ComputerOutlinedIcon,
  personal: FavoriteBorderOutlinedIcon,
  escuela: AutoStoriesOutlinedIcon,
};

/** La carita de un resultado, en un círculo del color del resultado. Es decoración: el resultado también se lee. */
function Cara({ resultado, tamano }: { resultado: ResultadoDeMateria | null; tamano: number }) {
  if (!resultado) return null;
  const { Cara: Icono, color, fondo } = CARAS[resultado];
  return (
    <Box
      aria-hidden
      data-resultado={resultado}
      sx={{
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        width: tamano,
        height: tamano,
        borderRadius: '50%',
        color,
        bgcolor: fondo,
        '& svg': { fontSize: Math.round(tamano * 0.82) },
      }}
    >
      <Icono />
    </Box>
  );
}

/** El alto de una tarjeta de materia, para que el esqueleto y la tarjeta ocupen lo mismo (sin saltos al llegar). */
const ALTO_VISUAL = 136;
const ALTO_CON_COLOR = 120;

/** Mientras llega la boleta: el hueco del resumen y seis tarjetas, con el aviso para el lector de pantalla. */
export function EsqueletoDeBoleta() {
  return (
    <Stack spacing={3} role="status" aria-live="polite" aria-busy>
      <SoloLector>Cargando tu boleta…</SoloLector>
      <Skeleton variant="rounded" height={112} />
      <Box sx={rejilla}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} variant="rounded" height={ALTO_VISUAL} />
        ))}
      </Box>
    </Stack>
  );
}

const rejilla = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
  listStyle: 'none',
  m: 0,
  p: 0,
} as const;

/**
 * La rejilla de las materias: 1 columna en teléfono, 2 desde `sm` y 3 desde `lg` (2 si son cuatro: queda 2 × 2).
 * Si aun así la última tarjeta quedaría sola en su renglón (tres materias en 2 columnas, siete en 3…), ocupa todo el
 * renglón: nunca un hueco a su lado (capataz: `tarjeta-huerfana`).
 */
function rejillaDe(n: number) {
  const columnasLg = n === 4 ? 2 : 3;
  const sola = (columnas: number) => (n > 1 && n % columnas === 1 ? '1 / -1' : 'auto');
  return {
    ...rejilla,
    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: `repeat(${columnasLg}, minmax(0, 1fr))` },
    '& > li:last-of-type': { gridColumn: { xs: 'auto', sm: sola(2), lg: sola(columnasLg) } },
  } as const;
}

/** Sin boleta publicada: lo dice con palabras de niño y dice cuándo llega. */
export function SinBoletaPublicada() {
  return (
    <EstadoVacio
      icono={<DescriptionOutlinedIcon />}
      titulo="Todavía no hay boleta publicada"
      descripcion="Tu colegio la publica al cerrar cada periodo. Cuando esté lista, la vas a ver aquí y te va a llegar un aviso."
    />
  );
}

/**
 * Una materia de la versión visual: ícono grande de su color, su carita grande y casi nada de texto. La letra es la
 * del producto (14 px, canon del capataz), salvo en preescolar (`grande`): ahí el nombre va a 22 px y el resultado a
 * 18 px, porque quien la lee apenas empieza a leer (decisión de Adam, 06-12-2026 19:46 UTC; excepción anotada en
 * `capataz.config.json`, grupo `alumno-preescolar`). La cifra se queda chica: es la de la boleta, no la protagonista.
 */
function TarjetaVisual({ m, grande = false }: { m: MateriaParaPintar; grande?: boolean }) {
  const Icono = ICONOS[m.aspecto.icono];
  const letraNombre = grande ? 'var(--ae-texto-xl)' : 'var(--ae-texto-sm)';
  const letraResultado = grande ? 'var(--ae-texto-lg)' : 'var(--ae-texto-sm)';
  return (
    <Card component="li" aria-label={frasePorMateria(m)} sx={{ minHeight: ALTO_VISUAL }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <IconoModulo modulo={m.aspecto.modulo} tamano={64}>
              <Icono />
            </IconoModulo>
            <Typography component="h3" sx={{ fontSize: letraNombre, fontWeight: 700, lineHeight: 'var(--ae-interlinea-normal)', minWidth: 0, overflowWrap: 'anywhere' }}>
              {m.nombre}
            </Typography>
          </Stack>
          {m.resultado && (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Cara resultado={m.resultado} tamano={48} />
              <Typography sx={{ color: CARAS[m.resultado].color, fontWeight: 700, fontSize: letraResultado }}>
                {ETIQUETA_DE_RESULTADO[m.resultado]}
              </Typography>
              <Typography className="ae-cifras" sx={{ ml: 'auto !important', color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
                {m.cifra}
              </Typography>
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Una materia de la versión con color: la calificación grande en el color de su resultado, y lo que dijo el maestro. */
function TarjetaConColor({ m }: { m: MateriaParaPintar }) {
  const Icono = ICONOS[m.aspecto.icono];
  const aspecto = m.resultado ? CARAS[m.resultado] : null;
  return (
    <Card component="li" aria-label={frasePorMateria(m)} sx={{ minHeight: ALTO_CON_COLOR }}>
      <CardContent sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 2, alignItems: 'center' }}>
        <Box
          aria-hidden
          sx={{
            display: 'grid',
            placeItems: 'center',
            width: 80,
            height: 80,
            borderRadius: 'var(--ae-radio-lg)',
            bgcolor: aspecto?.fondo ?? 'var(--ae-superficie-hundida)',
            color: aspecto?.color ?? 'var(--ae-texto)',
          }}
        >
          <Typography className="ae-cifras" component="span" sx={{ fontSize: 'var(--ae-texto-3xl)', fontWeight: 700, lineHeight: 1 }}>
            {m.cifra}
          </Typography>
        </Box>
        <Stack spacing={0.75} sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            <IconoModulo modulo={m.aspecto.modulo} tamano={28}>
              <Icono />
            </IconoModulo>
            <Typography component="h3" sx={{ fontSize: 'var(--ae-texto-sm)', fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>
              {m.nombre}
            </Typography>
          </Stack>
          {m.resultado && (
            <Stack direction="row" spacing={1} alignItems="center">
              <Cara resultado={m.resultado} tamano={24} />
              <Typography sx={{ color: CARAS[m.resultado].color, fontWeight: 700, fontSize: 'var(--ae-texto-sm)' }}>
                {ETIQUETA_DE_RESULTADO[m.resultado]}
              </Typography>
            </Stack>
          )}
          {m.comentario && (
            <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)', overflowWrap: 'anywhere' }}>
              {m.comentario}
            </Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/** El resumen de arriba: la carita grande del promedio y el periodo. */
function Resumen({ boleta, presentacion }: { boleta: BoletaDelAlumno; presentacion: PresentacionDeBoleta }) {
  const r = resultadoDeLaBoleta(boleta);
  const nombre = primerNombre(boleta.alumno.persona.nombre);
  const aspecto = r?.resultado ? CARAS[r.resultado] : null;
  return (
    <Card component="section" aria-labelledby="resumen-boleta">
      <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
        {r?.resultado && <Cara resultado={r.resultado} tamano={presentacion === 'VISUAL' ? 80 : 64} />}
        <Box sx={{ minWidth: 0 }}>
          <Typography id="resumen-boleta" component="h2" sx={{ fontSize: 'var(--ae-texto-xl-alto)', fontWeight: 700, lineHeight: 'var(--ae-interlinea-apretada)' }}>
            {r?.resultado ? `${ETIQUETA_DE_RESULTADO[r.resultado]}, ${nombre}` : nombre}
          </Typography>
          <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>
            {periodoLegible(boleta.periodo)} · ciclo {boleta.ciclo.nombre}
          </Typography>
        </Box>
        {presentacion === 'CON_COLOR' && r && (
          <Box sx={{ ml: { sm: 'auto' } }}>
            <Typography
              className="ae-cifras"
              aria-label={`Promedio ${r.cifra}`}
              sx={{ fontSize: 'var(--ae-texto-3xl)', fontWeight: 700, lineHeight: 1, color: aspecto?.color ?? 'var(--ae-texto)' }}
            >
              {r.cifra}
            </Typography>
            <Typography sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)' }}>Promedio</Typography>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * La boleta publicada del alumno, en su versión visual. `boletas` son solo las suyas y publicadas (la API no manda
 * otra cosa). Cargando y vacío los pinta esta misma pieza; el error lo pinta la pantalla (con su reintento).
 */
export function BoletaDelAlumnoVisual({
  boletas,
  pedida,
}: {
  /** `null` mientras llega. */
  boletas: readonly BoletaDelAlumno[] | null;
  /** La boleta que pide la dirección (`?boleta=`, que llega del aviso). */
  pedida?: string | null;
}) {
  const [elegida, setElegida] = React.useState<string | null>(null);

  if (boletas === null) return <EsqueletoDeBoleta />;
  if (boletas.length === 0) return <SinBoletaPublicada />;

  const ordenadas = boletasDelMasNuevoAlMasViejo(boletas);
  const abierta = boletaQueSeAbre(ordenadas, elegida ?? pedida)!;
  const presentacion = presentacionDeLaBoleta(abierta);
  const materias = materiasParaPintar(abierta);

  return (
    <Stack spacing={3}>
      {ordenadas.length > 1 && (
        <ToggleButtonGroup
          exclusive
          value={abierta.id}
          onChange={(_, valor: string | null) => valor && setElegida(valor)}
          aria-label="Periodo de la boleta"
          sx={{ flexWrap: 'wrap', gap: 1, '& .MuiToggleButton-root': { minHeight: 48, minWidth: 96, px: 2.5, fontSize: 'var(--ae-texto-sm)', borderRadius: 'var(--ae-radio-md) !important', border: '1px solid var(--ae-borde-control) !important' } }}
        >
          {ordenadas.map((b) => (
            <ToggleButton key={b.id} value={b.id}>
              {periodoLegible(b.periodo)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}

      <Resumen boleta={abierta} presentacion={presentacion} />

      {materias.length === 0 ? (
        <EstadoVacio
          icono={<DescriptionOutlinedIcon />}
          titulo="Esta boleta todavía no trae materias"
          descripcion="Tu colegio la publicó sin calificaciones. Pregúntale a tu maestro o a tu maestra."
        />
      ) : (
        <Box component="ul" aria-label="Mis materias" sx={rejillaDe(materias.length)}>
          {materias.map((m) =>
            presentacion === 'VISUAL' ? <TarjetaVisual key={m.id} m={m} grande={abierta.alumno.nivel === 'PREESCOLAR'} /> : <TarjetaConColor key={m.id} m={m} />,
          )}
        </Box>
      )}
    </Stack>
  );
}
