'use client';

import * as React from 'react';
import { Box, Skeleton, Stack, Typography } from '@mui/material';
import type { AcumuladoDelHijo } from '../../../lib/api';

/**
 * Lo que lleva el hijo en el periodo, y lo que lleva su salón.
 *
 * ── Por qué esto está en la tarjeta y no en una pantalla aparte ──
 *
 * Porque el papá no va a ir a buscarlo. La evidencia que justifica esta pieza
 * —Rogers y Feller, *Nature Human Behaviour* 2018, sobre 28,000 alumnos— dice
 * que el mecanismo es que **los tutores subestiman cuánto se acumula**: cada
 * falta suelta parece poca cosa. Si el dato vive detrás de un clic, no corrige
 * nada. Va al lado de la hora de entrada, que es lo que sí abren.
 *
 * En ese estudio, un recordatorio genérico bajó la probabilidad de faltar un
 * 8 %; decir el número de días faltados, un 10 %; y decirlo **comparado con lo
 * normal en su salón**, un 11 %. De ahí que la comparación no sea un adorno:
 * es la mitad del efecto.
 *
 * ── Las tres reglas de tono ──
 *
 * 1. **Cero faltas no se celebra ni se calla: se dice.** «Sin faltas este
 *    bimestre» es la confirmación que un papá quiere leer, y es la mitad de
 *    los casos. Una tarjeta que solo aparece con malas noticias entrena a
 *    temerla.
 * 2. **Nunca se compara si no se puede comparar.** `faltasTipicasDelGrupo` a
 *    `null` significa «no se compara» —grupo de menos de cinco, o sin grupo—.
 *    Escribir «el grupo lleva 0» ahí sería inventar, y además dejaría deducir
 *    las faltas de los otros dos niños del salón.
 * 3. **Lo justificado se nombra.** Un papá que avisó y ve su falta contada
 *    igual que la de quien no avisó deja de avisar. Se resta y se dice.
 */

/** «3 faltas» / «1 falta» / «Sin faltas». La cifra manda, no el adjetivo. */
function frasePrincipal(a: AcumuladoDelHijo): string {
  if (a.faltas === 0) {
    // Lo justificado no está en `faltas`: «entró todos los días» sería falso.
    return a.faltasJustificadas > 0 ? 'Todos sus días con entrada o justificados' : 'Entró todos los días';
  }
  return `${a.faltas} ${a.faltas === 1 ? 'día sin registro de entrada' : 'días sin registro de entrada'}`;
}

/**
 * El renglón de contexto. Se compone de piezas que pueden faltar, y el orden
 * importa: primero el tramo —para que la cifra signifique algo—, luego lo
 * justificado, luego los retardos.
 */
function detalle(a: AcumuladoDelHijo): string {
  /* El nombre del periodo va tal cual, sin minusculizar y sin preposición.
     Decía «en ${nombre.toLowerCase()}» y en pantalla salía «Sin faltas en
     primer bimestre», que cojea; y con los planteles que nombran el periodo
     por clave —«2026-T1», que es lo que el catálogo admite— habría salido
     «en 2026-t1». Un nombre propio no se declina ni se baja de caja: se
     enseña. La separación por puntos ya lo lee bien. */
  const partes = [a.periodo.nombre];
  if (a.faltasJustificadas > 0) {
    partes.push(
      `${a.faltasJustificadas} ${a.faltasJustificadas === 1 ? 'día justificado' : 'días justificados'} aparte`,
    );
  }
  if (a.retardos > 0) {
    partes.push(`${a.retardos} ${a.retardos === 1 ? 'entrada' : 'entradas'} después del cierre`);
  }
  return partes.join(' · ');
}

/**
 * La comparación, o nada.
 *
 * Se escribe en el habla del colegio —«lo normal en su salón»— y no como
 * estadística: «la moda del grupo» no significa nada para quien lo lee. Cuando
 * el hijo va igual o mejor que lo normal, se dice también: es el caso que
 * tranquiliza, y callarlo dejaría la comparación solo para regañar.
 */
function comparacion(a: AcumuladoDelHijo): { texto: string; tono: 'bien' | 'aviso' | 'neutro' } | null {
  const tipico = a.faltasTipicasDelGrupo;
  if (tipico === null) return null;

  /* «lo normal son 1» estaba mal y solo se vio en pantalla: el número manda
     sobre el verbo. Con cero se dice de otra forma, porque «lo normal es 0
     faltas» se lee como una cifra y no como lo que significa. */
  const loNormal =
    tipico === 0
      ? 'En su salón lo normal es entrar todos los días.'
      : tipico === 1
        ? 'En su salón lo normal es 1 día sin registro.'
        : `En su salón lo normal son ${tipico} días sin registro.`;

  if (a.faltas > tipico) return { texto: loNormal, tono: 'aviso' };
  if (a.faltas < tipico) return { texto: loNormal, tono: 'bien' };
  return { texto: 'Va como lo normal en su salón.', tono: 'neutro' };
}

const COLOR: Record<'bien' | 'aviso' | 'neutro', string> = {
  bien: 'var(--ae-acceso-permitido)',
  aviso: 'var(--ae-acceso-retardo)',
  neutro: 'var(--ae-texto-suave)',
};

export function AcumuladoDelPeriodo({ acumulado }: { acumulado: AcumuladoDelHijo | null }) {
  // Sin dato no se pinta un hueco ni un esqueleto: la tarjeta ya contestó la
  // pregunta principal —si llegó hoy— y esto es el añadido. Un cargador aquí
  // haría parecer que falta lo importante.
  if (!acumulado) return null;

  const comp = comparacion(acumulado);
  const hayFaltas = acumulado.faltas > 0;

  return (
    <Box
      sx={{
        mt: 0.5,
        pt: 1.5,
        borderTop: '1px solid var(--ae-borde)',
      }}
    >
      <Stack
        direction="row"
        alignItems="baseline"
        spacing={1}
        sx={{ flexWrap: 'wrap', rowGap: 0.25 }}
      >
        <Typography
          component="p"
          className="ae-cifras"
          sx={{
            fontSize: 'var(--ae-texto-base)',
            fontWeight: 700,
            lineHeight: 'var(--ae-interlinea-apretada)',
            color: hayFaltas ? 'var(--ae-texto)' : 'var(--ae-acceso-permitido)',
          }}
        >
          {frasePrincipal(acumulado)}
        </Typography>
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
          {detalle(acumulado)}
        </Typography>
      </Stack>

      {comp && (
        <Typography variant="body2" sx={{ color: COLOR[comp.tono], mt: 0.25 }}>
          {comp.texto}
        </Typography>
      )}
    </Box>
  );
}

/**
 * El hueco del acumulado mientras llega (va en la fase 2, la consulta más cara).
 * Mide lo que medirá el bloque con su comparación —dos renglones—, para que el
 * botón «Ver cómo va…» de la tarjeta no baje cuando llegue. Sin comparación
 * (grupo de menos de cinco) el bloque real es un renglón más bajo.
 */
export function AcumuladoEsqueleto() {
  return (
    <Box
      aria-hidden
      sx={{
        mt: 0.5,
        pt: 1.5,
        borderTop: '1px solid var(--ae-borde)',
      }}
    >
      <Skeleton variant="text" width="60%" sx={{ fontSize: 'var(--ae-texto-base)', lineHeight: 'var(--ae-interlinea-apretada)' }} />
      <Skeleton variant="text" width="75%" sx={{ mt: 0.25 }} />
    </Box>
  );
}
