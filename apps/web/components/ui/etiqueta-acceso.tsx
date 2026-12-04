'use client';

import * as React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import ScheduleIcon from '@mui/icons-material/Schedule';
import SignalWifiStatusbarConnectedNoInternet4Icon from '@mui/icons-material/SignalWifiStatusbarConnectedNoInternet4';

/**
 * El semáforo de acceso, pintado. Verde pasó, rojo no pasó, ámbar llegó tarde,
 * gris el lector lleva horas callado.
 *
 * Úsalo en cualquier sitio donde se hable de una persona cruzando una puerta:
 * la bitácora, la lista de eventos, la caseta, el resumen de asistencia. NO
 * uses `<Chip color="success">` para eso — `success` es el verde de la marca y
 * cambia con el colegio; esto no cambia nunca, y el porqué está escrito en
 * `packages/diseno/src/dominio.css`.
 *
 * Lleva icono además de color a propósito: el 8 % de los hombres no distingue
 * bien rojo de verde, y el operador de caseta no puede permitirse dudar.
 */
export type EstadoAcceso = 'permitido' | 'denegado' | 'retardo' | 'silencioso';

const ESTILO: Record<
  EstadoAcceso,
  { etiqueta: string; color: string; fondo: string; icono: React.ReactNode }
> = {
  permitido: {
    etiqueta: 'Permitido',
    color: 'var(--ae-acceso-permitido)',
    fondo: 'var(--ae-acceso-permitido-fondo)',
    icono: <CheckCircleIcon fontSize="inherit" />,
  },
  denegado: {
    etiqueta: 'Denegado',
    color: 'var(--ae-acceso-denegado)',
    fondo: 'var(--ae-acceso-denegado-fondo)',
    icono: <CancelIcon fontSize="inherit" />,
  },
  retardo: {
    etiqueta: 'Retardo',
    color: 'var(--ae-acceso-retardo)',
    fondo: 'var(--ae-acceso-retardo-fondo)',
    icono: <ScheduleIcon fontSize="inherit" />,
  },
  silencioso: {
    etiqueta: 'Lector silencioso',
    color: 'var(--ae-acceso-silencioso)',
    fondo: 'var(--ae-acceso-silencioso-fondo)',
    icono: <SignalWifiStatusbarConnectedNoInternet4Icon fontSize="inherit" />,
  },
};

export function EtiquetaAcceso({
  estado,
  texto,
  /** `grande` es para la caseta: se lee de pie, a metro y medio. */
  tamano = 'normal',
}: {
  estado: EstadoAcceso;
  /** Sustituye a la etiqueta por omisión. Para detallar el motivo del rechazo. */
  texto?: string;
  /** `quiosco`: la letra chica de la caseta (16 px: ninguna letra de un quiosco baja de ahí). */
  tamano?: 'normal' | 'quiosco' | 'grande';
}) {
  const e = ESTILO[estado];
  const grande = tamano === 'grande';
  const quiosco = tamano === 'quiosco';

  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={grande ? 1.5 : quiosco ? 1 : 0.75}
      sx={{
        display: 'inline-flex',
        px: grande ? 2.5 : quiosco ? 2 : 1,
        py: grande ? 1.5 : 0.5,
        borderRadius: 'var(--ae-radio-pill)',
        bgcolor: e.fondo,
        color: e.color,
        border: `1px solid ${e.color}`,
        fontSize: grande ? 'var(--ae-texto-2xl)' : quiosco ? '16px' : 'var(--ae-texto-xs)',
        maxWidth: '100%',
      }}
    >
      {/* El icono se mide en `em`, contra el texto de al lado, y no en un
          `2rem`/`1rem` sueltos: así la proporción se conserva sola en los dos
          tamaños y no hay dos valores que se puedan desincronizar. */}
      <Box sx={{ display: 'flex', fontSize: '1.15em' }} aria-hidden>
        {e.icono}
      </Box>
      <Typography
        component="span"
        sx={{ fontWeight: 700, fontSize: 'inherit', lineHeight: 'var(--ae-interlinea-apretada)', color: 'inherit' }}
      >
        {texto ?? e.etiqueta}
      </Typography>
    </Stack>
  );
}
