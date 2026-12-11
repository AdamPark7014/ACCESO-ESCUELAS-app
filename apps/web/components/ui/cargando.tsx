'use client';

import * as React from 'react';
import { Box, Card, CardContent, Skeleton, Stack } from '@mui/material';
import { Kpi } from './kpi';
import { SoloLector } from './solo-lector';

/**
 * Estados de carga. Esqueletos, no ruedas girando.
 *
 * Once de las dieciséis pantallas no mostraban NADA mientras cargaban: la
 * página aparecía vacía y el usuario, razonablemente, concluía que no había
 * datos. Luego llegaban los datos y todo saltaba de sitio.
 *
 * La rueda tampoco resuelve eso: dice «espera» pero no dice cuánto ni de qué
 * forma va a quedar la pantalla. El esqueleto sí, y además reserva el hueco,
 * así que el contenido no empuja nada al llegar.
 *
 * Regla para las pantallas: si el estado inicial de un `useState` es `null`
 * o `[]`, hay que distinguir «cargando» de «vacío». Son cosas distintas y se
 * ven distintas — `<Cargando/>` y `<EstadoVacio/>`.
 */

/** Bloque de carga genérico, del tamaño de una tarjeta. */
export function Cargando({
  etiqueta = 'Cargando…',
  alto = 120,
}: {
  etiqueta?: string;
  alto?: number;
}) {
  return (
    <Card role="status" aria-live="polite" aria-busy>
      <CardContent>
        {/* El bloque de ocultación se movió a `ui/solo-lector.tsx`, con la nota
            de por qué `width: 1` no vale. Aquí se consume, no se repite. */}
        <SoloLector>{etiqueta}</SoloLector>
        <Stack spacing={1.5}>
          <Skeleton variant="text" width="35%" sx={{ fontSize: 'var(--ae-texto-xl)' }} />
          <Skeleton variant="rounded" height={alto} />
        </Stack>
      </CardContent>
    </Card>
  );
}

/**
 * `n` filas del alto de una fila de tabla. Para listas y tablas mientras
 * llega la primera página.
 */
export function FilasEsqueleto({ n = 5, alto = 44 }: { n?: number; alto?: number }) {
  return (
    <Stack spacing={1} role="status" aria-live="polite" aria-busy aria-label="Cargando filas">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton
          key={i}
          variant="rounded"
          height={alto}
          // Se degrada el ancho para que parezca una lista y no un bloque
          // sólido: el ojo entiende antes «esto va a ser una tabla».
          sx={{ opacity: 1 - i * (0.5 / Math.max(n, 1)) }}
        />
      ))}
    </Stack>
  );
}

/** Rejilla de indicadores en carga. Va con `<FilaKpis>`. */
export function KpisEsqueleto({ n = 4, conEnlace = true }: { n?: number; conEnlace?: boolean }) {
  // Es el mismo `Kpi` en modo cargando (icono, etiqueta, cifra y ayuda): antes
  // eran dos líneas sueltas más bajas que la tarjeta real y, al llegar los
  // datos, todo lo de abajo brincaba 50 px (capataz, 03-12-2026: CLS 0.14).
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Kpi
          key={i}
          cargando
          etiqueta={' '}
          valor=""
          ayuda={' '}
          // Con enlace (invisible): la mayoría de los indicadores llevan a una lista y la tarjeta real
          // mide una línea más que una sin enlace.
          // `conEnlace={false}` para las pantallas cuyas tarjetas no llevan a ningún lado (entradas del plantel): con la
          // línea de enlace de más el esqueleto medía 27 px de más y al llegar los datos todo subía.
          href={conEnlace ? '#' : undefined}
          etiquetaEnlace={' '}
          icono={<Box sx={{ width: 24, height: 24 }} />}
        />
      ))}
    </>
  );
}
