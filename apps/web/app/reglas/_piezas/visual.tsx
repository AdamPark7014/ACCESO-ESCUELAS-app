'use client';

import * as React from 'react';
import type { SvgIconProps } from '@mui/material';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import VerifiedIcon from '@mui/icons-material/VerifiedUserOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import TimerIcon from '@mui/icons-material/TimerOutlined';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';
import NotificationsOffIcon from '@mui/icons-material/NotificationsOffOutlined';
import type { EfectoRegla } from '../../../lib/api';
import type { InfoEfecto } from './describir';

/** Color por tono de efecto. Todo sale de tokens: nada en duro. */
export const TONO: Record<InfoEfecto['tono'], { color: string; fondo: string }> = {
  vigila: { color: 'var(--ae-aviso)', fondo: 'var(--ae-aviso-fondo)' },
  permite: { color: 'var(--ae-exito)', fondo: 'var(--ae-exito-fondo)' },
  relaja: { color: 'var(--ae-info)', fondo: 'var(--ae-info-fondo)' },
  calla: { color: 'var(--ae-acceso-silencioso)', fondo: 'var(--ae-acceso-silencioso-fondo)' },
};

const ICONOS: Record<EfectoRegla, React.ComponentType<SvgIconProps>> = {
  ALERTA_SALIDA: LogoutIcon,
  AUTORIZAR_SALIDA: VerifiedIcon,
  ALERTA_PASO: VisibilityIcon,
  TOLERANCIA_ENTRADA: TimerIcon,
  EXIMIR_RETARDO: EventAvailableIcon,
  SILENCIAR_AVISO_TUTOR: NotificationsOffIcon,
};

export function IconoEfecto({ efecto, ...props }: { efecto: EfectoRegla } & SvgIconProps) {
  const Icono = ICONOS[efecto];
  return <Icono {...props} />;
}
