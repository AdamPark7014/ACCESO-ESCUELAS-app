import * as React from 'react';
import LoginOutlinedIcon from '@mui/icons-material/LoginOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import FaceRetouchingNaturalOutlinedIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import SummarizeOutlinedIcon from '@mui/icons-material/SummarizeOutlined';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import type { Modulo } from '@escuela/diseno';

/**
 * El icono, el módulo (color) y la frase de cada tipo de aviso que sigue
 * existiendo en un producto «solo accesos». Lo comparten el bloque «Avisos» de
 * la portada y la bandeja: dos pantallas que dicen lo mismo con las mismas
 * palabras.
 *
 * El tipo se convierte en icono y frase —nunca el nombre del enum en
 * mayúsculas— y el color es el del módulo al que pertenece el aviso, no un
 * gris: entradas y salidas en el verde azulado de asistencia, cobros en el
 * verde del dinero, permisos en el azul pizarra del acceso.
 */
export interface AspectoDeAviso {
  icono: React.ReactNode;
  /** La frase corta que nombra la categoría («Entrada al plantel»). */
  que: string;
  modulo: Modulo;
}

const ASPECTO: Record<string, AspectoDeAviso> = {
  ENTRADA: { icono: <LoginOutlinedIcon />, que: 'Entrada al plantel', modulo: 'asistencia' },
  SALIDA: { icono: <LogoutOutlinedIcon />, que: 'Salida del plantel', modulo: 'asistencia' },
  INASISTENCIA: { icono: <PersonOffOutlinedIcon />, que: 'Sin entrada', modulo: 'asistencia' },
  COBRO: { icono: <PaymentsOutlinedIcon />, que: 'Pagos', modulo: 'dinero' },
  CONSENTIMIENTO: { icono: <FaceRetouchingNaturalOutlinedIcon />, que: 'Permiso de rostro', modulo: 'acceso' },
  RESUMEN_DIARIO: { icono: <SummarizeOutlinedIcon />, que: 'Resumen del día', modulo: 'avisos' },
};

const GENERICO: AspectoDeAviso = {
  icono: <NotificationsNoneOutlinedIcon />,
  que: 'Aviso del colegio',
  modulo: 'avisos',
};

export function aspectoDeAviso(tipo: string): AspectoDeAviso {
  return ASPECTO[tipo] ?? GENERICO;
}
