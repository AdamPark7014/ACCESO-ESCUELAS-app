/**
 * Bloqueo por intentos fallidos. Puro: sin Prisma.
 *
 * 5 contraseñas malas seguidas cierran la cuenta 15 minutos. Al vencer el
 * bloqueo el contador vuelve a cero: en NEXARA el contador no se reiniciaba y
 * una sola falla después del bloqueo volvía a cerrar la cuenta (27-11-2026).
 */
export const INTENTOS_MAXIMOS = 5;
export const MINUTOS_BLOQUEO = 15;

export interface EstadoBloqueo {
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
}

export function estaBloqueado(e: EstadoBloqueo, ahora: Date): boolean {
  return e.bloqueadoHasta !== null && e.bloqueadoHasta.getTime() > ahora.getTime();
}

/** El estado después de una contraseña mala. */
export function trasFallo(e: EstadoBloqueo, ahora: Date): EstadoBloqueo {
  // Un bloqueo ya vencido no cuenta: se empieza de cero.
  const previos = e.bloqueadoHasta && !estaBloqueado(e, ahora) ? 0 : e.intentosFallidos;
  const intentos = previos + 1;
  if (intentos >= INTENTOS_MAXIMOS) {
    return {
      intentosFallidos: 0,
      bloqueadoHasta: new Date(ahora.getTime() + MINUTOS_BLOQUEO * 60_000),
    };
  }
  return { intentosFallidos: intentos, bloqueadoHasta: null };
}

export const SIN_BLOQUEO: EstadoBloqueo = Object.freeze({ intentosFallidos: 0, bloqueadoHasta: null });
