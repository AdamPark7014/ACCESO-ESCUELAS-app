'use client';

import * as React from 'react';
import { Card, CardContent, Skeleton, Stack } from '@mui/material';
import { SoloLector } from '../../../components/ui/solo-lector';

/**
 * Los huecos de la portada mientras llega cada tanda.
 *
 * ── Por qué existen ──
 *
 * La portada carga en dos fases (ver `page.tsx`): «Hoy» y la tira de resumen
 * salen juntos, y avisos, pagos y permiso de rostro llegan cada uno por su
 * lado. Si cada bloque pintara «Cargando…» de una línea, brincaría al llegar su
 * contenido. Aquí cada bloque reserva **su alto final** y el contenido real
 * entra en ese mismo hueco: nada se mueve.
 *
 * ── De dónde salen los altos ──
 *
 * Se midieron en la escuela simulada (3 hijos, una familia con deuda) y se
 * guardan aquí, con su porqué, para que un cambio de diseño en un bloque tenga
 * un solo sitio donde reajustarlos. Son los de la tarjeta, sin el título: el
 * título lo pone `Seccion` y es el mismo con o sin datos. Donde el alto depende
 * de cuántos hijos hay, se calcula con ellos (`altoDeRostro`).
 */

/** Una tarjeta de hijo de «Hoy» con su hora, la franja de «Justificar» y el botón (teléfono / desde 600 px). */
export const ALTO_TARJETA_HIJO = { xs: 271, sm: 215 } as const;

/** El bloque de avisos con tres avisos y su pie «Ver todos»: lo que más se ve en una familia con entradas y salidas diarias. */
export const ALTO_AVISOS = { xs: 245, sm: 245 } as const;

/** El bloque de pagos con saldo en dos hijos: total, desglose por hijo y el botón. */
export const ALTO_PAGOS = { xs: 265, sm: 269 } as const;

/** «Entrar con la cara»: lo fijo (descripción y enlace) más lo que mide cada hijo. */
export const ALTO_ROSTRO = {
  xs: { base: 132, porHijo: 81 },
  sm: { base: 120, porHijo: 69 },
} as const;

type Alto = { xs: number; sm: number };

/** El alto del bloque de permisos de rostro para `n` hijos. */
export function altoDeRostro(n: number): Alto {
  const k = Math.max(1, n);
  return {
    xs: ALTO_ROSTRO.xs.base + ALTO_ROSTRO.xs.porHijo * k,
    sm: ALTO_ROSTRO.sm.base + ALTO_ROSTRO.sm.porHijo * k,
  };
}

/**
 * Una tarjeta gris que ya mide lo que medirá el contenido. El rótulo es para
 * el lector de pantalla: lo que se ve son barras, y «sin nombre» no dice nada.
 */
export function EsqueletoDeSeccion({ alto, etiqueta }: { alto: Alto; etiqueta: string }) {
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
