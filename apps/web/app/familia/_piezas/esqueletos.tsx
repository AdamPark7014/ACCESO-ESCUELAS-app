'use client';

import * as React from 'react';
import { Card, CardContent, Skeleton, Stack } from '@mui/material';
import { SoloLector } from '../../../components/ui/solo-lector';

/**
 * Los huecos del portal mientras llega cada tanda.
 *
 * ── Por qué existen ──
 *
 * El portal carga en dos fases (ver `page.tsx`): «Hoy» sale primero, el resto
 * llega junto un momento después. Con la fase 2 pintando textos de «Cargando…»
 * de una línea, cada sección brincaba al llegar su contenido (CLS 0.7 en el
 * teléfono). En la rebanada 3 se tapó con un esqueleto único hasta que llegaba
 * todo, y a cambio el papá miraba una pantalla en blanco aunque «¿llegó?» ya
 * estuviera contestado. Aquí cada sección reserva **su alto final** y el
 * contenido real entra en ese mismo hueco: nada brinca y «Hoy» sale primero.
 *
 * ── De dónde salen los altos ──
 *
 * Se midieron en la escuela simulada (3 hijos, un tutor con deuda) y se
 * guardan aquí, con su porqué, para que un cambio de diseño en una sección
 * tenga un solo sitio donde reajustarlos. Son los de la tarjeta, sin el
 * título: el título lo pone `Seccion` y es el mismo con o sin datos. Donde el
 * alto depende de cuántos hijos hay, se da por hijo (`porHijo`).
 *
 * Con otros datos el contenido real medirá otra cosa y la sección crecerá o
 * se encogerá una vez, pero lo que baja de ahí cae casi siempre bajo el
 * pliegue: lo único que está a la vista al cargar es «Hoy» y la tira de
 * pendientes, y esas dos sí reservan lo suyo con exactitud.
 */

/** Alto de una tarjeta de hijo de «Hoy»: 416–429 px en teléfono, 373–396 en tablet y escritorio. */
export const ALTO_TARJETA_HIJO = { xs: 420, md: 380 } as const;

/** Tarjeta de «Avisos» al día: una fila con icono (69 px). Con avisos sin leer crece. */
export const ALTO_AVISOS = 69;

/** Tarjeta de «Pagos» con saldo: total, desglose por hijo, botón y nota (371 px). */
export const ALTO_PAGOS = { xs: 371, md: 371 } as const;

/** Un hijo dentro de «Próximas entregas»: nombre y hasta cuatro entregas. */
export const ALTO_ENTREGAS_POR_HIJO = { xs: 470, md: 375 } as const;

/** Un hijo dentro de «Calificaciones»: promedio y sus materias en chips. */
export const ALTO_NOTAS_POR_HIJO = { xs: 125, md: 70 } as const;

/** Un hijo dentro de «Lo que autorizaste»: sus propósitos con interruptor. */
export const ALTO_PERMISOS_POR_HIJO = { xs: 270, md: 220 } as const;

type Alto = number | { xs: number; md: number };

/** Multiplica un alto (fijo o por breakpoint) por la cantidad de hijos. */
export function porHijos(alto: { xs: number; md: number }, n: number) {
  const k = Math.max(1, n);
  return { xs: alto.xs * k, md: alto.md * k };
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
