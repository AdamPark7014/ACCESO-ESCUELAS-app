'use client';

import * as React from 'react';
import { Box, Card, CardContent, Skeleton, Stack } from '@mui/material';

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
        {/* Solo para lectores de pantalla. Ojo con `sx`: un `width: 1` ahí NO
            es un píxel, es el 100 % —MUI trata 0..1 como fracción—, y este
            bloque acabó midiendo 1265 px y empujando el documento 300 px a la
            derecha en toda la app. Va en px explícitos. */}
        <Box
          sx={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            whiteSpace: 'nowrap',
          }}
        >
          {etiqueta}
        </Box>
        <Stack spacing={1.5}>
          <Skeleton variant="text" width="35%" sx={{ fontSize: '1.5rem' }} />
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
export function KpisEsqueleto({ n = 4 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Card key={i}>
          <CardContent>
            <Skeleton variant="text" width="60%" />
            <Skeleton variant="text" width="40%" sx={{ fontSize: '2rem' }} />
          </CardContent>
        </Card>
      ))}
    </>
  );
}
