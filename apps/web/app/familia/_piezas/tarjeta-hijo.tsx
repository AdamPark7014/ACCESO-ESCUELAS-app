'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { HijoPortalFamilia } from '@escuela/dominio';
import { EtiquetaAcceso, Iniciales, colorDeNombre } from '../../../components/ui';
import { nivelLegible } from '../../../lib/formato';
import type { EstadoDelDia } from './dia-escolar';
import { diasSinEntradaTexto, presentarDia, type TonoDelDia } from './presentar-dia';
import { ALTO_TARJETA_HIJO } from './esqueletos';

/**
 * La tarjeta que contesta la pregunta por la que un papá abre esto: ¿llegó mi
 * hijo y a qué hora?, ¿ya se fue?
 *
 * Una por hijo. El dato grande es la HORA con su verbo; la pastilla solo la
 * matiza. Cada hijo lleva su color (el del círculo de iniciales, que sale del
 * nombre y no cambia entre visitas) también en el filo izquierdo, para que con
 * tres tarjetas seguidas no haya que leer el nombre para saber cuál es cuál.
 *
 * Sin foto, a propósito: el colegio no guarda fotografías de menores (ADR-0005).
 * El círculo con iniciales no es un hueco esperando la foto; es la decisión.
 *
 * Todo lo que se puede hacer desde aquí está a un toque: justificar los días
 * sin entrada y avisar que hoy no va.
 */

const COLOR_TITULAR: Record<TonoDelDia, string> = {
  permitido: 'var(--ae-acceso-permitido)',
  retardo: 'var(--ae-acceso-retardo)',
  aviso: 'var(--ae-aviso)',
  neutro: 'var(--ae-texto)',
};

export function TarjetaHijo({
  hijo,
  estado,
  faltas,
}: {
  hijo: HijoPortalFamilia;
  estado: EstadoDelDia;
  /** Días sin entrada del periodo. `null` si no llegó o falló: la línea simplemente no sale. */
  faltas: number | null;
}) {
  const nombre = hijo.persona.nombre;
  const dia = presentarDia(estado);
  const sinEntrada = diasSinEntradaTexto(faltas);
  const color = colorDeNombre(nombre);

  // La rejilla se arma con lo que hay: un área vacía dejaría su separación en el teléfono.
  const areas = (columnas: boolean) =>
    [
      columnas && dia.puedeAvisarAusencia ? '"cab accion"' : '"cab"',
      columnas && dia.puedeAvisarAusencia ? '"hora hora"' : '"hora"',
      ...(sinEntrada ? [columnas && dia.puedeAvisarAusencia ? '"faja faja"' : '"faja"'] : []),
      ...(!columnas && dia.puedeAvisarAusencia ? ['"accion"'] : []),
    ].join(' ');

  return (
    <Card component="article" aria-label={nombre} sx={{ borderLeft: `4px solid ${color}` }}>
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            // Teléfono: una columna, el botón al final y a lo ancho. Desde 600 px: el botón junto al nombre.
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: dia.puedeAvisarAusencia ? 'minmax(0, 1fr) auto' : 'minmax(0, 1fr)' },
            gridTemplateAreas: { xs: areas(false), sm: areas(true) },
            alignItems: 'center',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ gridArea: 'cab', minWidth: 0 }}>
            <Iniciales nombre={nombre} tamano={44} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                {nombre}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {hijo.grupo?.nombre ?? 'Sin grupo'} · {nivelLegible(hijo.nivel)}
              </Typography>
            </Box>
          </Stack>

          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ gridArea: 'hora', flexWrap: 'wrap', columnGap: 1.5, rowGap: 1 }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h4"
                component="p"
                className="ae-cifras"
                sx={{ color: COLOR_TITULAR[dia.tonoTitular], lineHeight: 'var(--ae-interlinea-apretada)' }}
              >
                {dia.titular}
              </Typography>
              {dia.detalle && (
                <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
                  {dia.detalle}
                </Typography>
              )}
            </Box>
            {dia.pastilla && <EtiquetaAcceso estado={dia.pastilla.tono} texto={dia.pastilla.texto} />}
          </Stack>

          {sinEntrada && (
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              spacing={1}
              sx={{
                gridArea: 'faja',
                pl: 1.5,
                pr: 0.5,
                minHeight: 48,
                borderRadius: 'var(--ae-radio-md)',
                bgcolor: 'var(--ae-aviso-fondo)',
              }}
            >
              <Typography variant="body2" className="ae-cifras">
                {sinEntrada}
              </Typography>
              <Button
                component={Link}
                href={`/familia/justificantes?hijo=${encodeURIComponent(hijo.id)}`}
                size="small"
                endIcon={<ChevronRightIcon />}
                aria-label={`Justificar los días sin entrada de ${nombre}`}
                sx={{ flexShrink: 0 }}
              >
                Justificar
              </Button>
            </Stack>
          )}

          {dia.puedeAvisarAusencia && (
            <Button
              component={Link}
              href={`/familia/justificantes?hijo=${encodeURIComponent(hijo.id)}`}
              variant="outlined"
              aria-label={`Avisar que no va hoy: ${nombre}`}
              sx={{ gridArea: 'accion' }}
            >
              Avisar que no va
            </Button>
          )}
        </Box>
      </CardContent>
    </Card>
  );
}

/** Mientras llegan los hijos y la asistencia: reserva el hueco de UNA tarjeta (ver `esqueletos.tsx`). */
export function TarjetaHijoEsqueleto() {
  return (
    <Card
      role="status"
      aria-busy
      aria-label="Cargando el día de tus hijos"
      sx={{ minHeight: ALTO_TARJETA_HIJO, borderLeft: '4px solid var(--ae-borde)' }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Skeleton variant="circular" width={44} height={44} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="text" width="60%" />
              <Skeleton variant="text" width="40%" />
            </Box>
          </Stack>
          <Skeleton variant="text" width="55%" sx={{ fontSize: 'var(--ae-texto-xl)' }} />
          <Skeleton variant="rounded" height={48} />
        </Stack>
      </CardContent>
    </Card>
  );
}
