import type { SentidoPaso } from '@prisma/client';

/**
 * Puerto ligero para proyectar EventoAcceso → AsistenciaMarcaje + aviso.
 * Vive en hikvision para que EventosService no importe EscuelaModule
 * (Escuela ya importa Hikvision; el ciclo se rompe con este token).
 *
 * La implementación se registra en un módulo @Global() de escuela y se
 * inyecta con @Optional() en EventosService.
 */
export const ASISTENCIA_SINK = Symbol('ASISTENCIA_SINK');

export type EventoParaProyectar = {
  id: string;
  personaId: string | null;
  puertaId: string | null;
  ocurrioEn: Date;
  exitoso: boolean;
};

export interface AsistenciaSink {
  /** `true` si creó un AsistenciaMarcaje nuevo. */
  proyectarEventoCreado(evento: EventoParaProyectar): Promise<boolean>;
}

/** Sentido de puerta si el campo existe (agente SENTIDO); si no, DESCONOCIDO. */
export function sentidoDesdePuerta(puerta: { sentido?: SentidoPaso | null } | null): SentidoPaso {
  const s = puerta?.sentido;
  return s === 'ENTRADA' || s === 'SALIDA' ? s : 'DESCONOCIDO';
}
