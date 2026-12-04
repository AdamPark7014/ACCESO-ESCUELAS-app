'use client';

import * as React from 'react';
import { Card, CardContent, Skeleton, Stack } from '@mui/material';
import { SoloLector } from '../../../components/ui/solo-lector';

/**
 * Los huecos de «Mi jornada» mientras llega cada tanda.
 *
 * ── Por qué existen ──
 *
 * La portada del maestro pedía todo en fila (cursos → pase de cada grupo →
 * día → ciclo → periodos → bandeja) y no pintaba nada hasta tener la última
 * respuesta: un esqueleto único de 480 px y luego, de golpe, la pantalla. Ahora
 * (ver `page.tsx`) las consultas salen en paralelo y cada pieza ocupa su sitio
 * cuando llega la suya, con el mismo patrón que la portada de familia:
 *
 *   1. El encabezado y las cuatro cifras están desde el primer cuadro; cada
 *      cifra mide lo mismo cargando que llena (`Kpi` ya lo garantiza).
 *   2. «Quién vino hoy» tiene su título y su explicación desde el primer
 *      cuadro; lo único que espera es la lista, y su hueco es el de aquí.
 *   3. La columna de la derecha (por calificar, lo que vence, atajos) NACE
 *      completa cuando llega todo lo que la afecta: nunca hay una tarjeta
 *      real debajo de otra que todavía va a crecer.
 *
 * Los altos son los medidos con la escuela simulada (docente de 3 cursos con
 * 73 alumnos y 6 tareas por calificar). La lista real casi siempre es más
 * larga que su hueco —73 renglones contra 8—, pero crece hacia abajo y bajo
 * ella no hay nada que empujar: lo de la derecha vive en otra columna (desde
 * 1200 px) o nace después (en pantalla angosta).
 */

/** Renglones del hueco de la lista del pase: lo que cabe sin dominar la pantalla. */
export const FILAS_DEL_PASE = 8;

/** Alto de un renglón del pase en el teléfono (checkbox de 44 px al tacto) y en escritorio. */
const ALTO_FILA = { xs: 56, md: 40 } as const;

/** Lateral de escritorio: «Por calificar» (6 tareas), «Vence esta semana» y «Ir a». */
export const ALTO_LATERAL = { porCalificar: 440, vence: 190, atajos: 200 } as const;

/** El hueco de la lista del pase: resumen por grupo y renglones del alto final. */
export function EsqueletoDeLista({ etiqueta }: { etiqueta: string }) {
  return (
    <Stack role="status" aria-live="polite" aria-busy spacing={1}>
      <SoloLector>{etiqueta}</SoloLector>
      <Skeleton variant="text" width="40%" aria-hidden />
      {Array.from({ length: FILAS_DEL_PASE }, (_, i) => (
        <Skeleton
          key={i}
          aria-hidden
          variant="rounded"
          sx={{ height: ALTO_FILA, width: `${100 - (i % 3) * 8}%` }}
        />
      ))}
    </Stack>
  );
}

/** Una tarjeta gris del alto de la que viene. Solo se pinta en pantalla ancha (la columna lateral). */
export function EsqueletoLateral({ alto, etiqueta }: { alto: number; etiqueta: string }) {
  return (
    <Card role="status" aria-live="polite" aria-busy sx={{ height: alto, overflow: 'hidden' }}>
      <CardContent>
        <SoloLector>{etiqueta}</SoloLector>
        <Stack spacing={1.5} aria-hidden>
          <Skeleton variant="text" width="45%" sx={{ fontSize: 'var(--ae-texto-lg)' }} />
          <Skeleton variant="text" width="80%" />
          <Skeleton variant="text" width="60%" />
        </Stack>
      </CardContent>
    </Card>
  );
}
