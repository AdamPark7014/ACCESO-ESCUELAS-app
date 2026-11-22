import type { EstadoVisita } from '@prisma/client';

/**
 * El ciclo de vida de un pase de visitante, en funciones puras.
 *
 * ```
 *   PROGRAMADA ──(HCT da el código)──▶ ACTIVA ──(salió)──▶ CONSUMIDA
 *       │                                │
 *       │  (reintentar el código)        ├──(se pasó la hora)──▶ EXPIRADA
 *       ▼                                │
 *   CANCELADA ◀──────────(cancelar)──────┘
 * ```
 *
 * Nada de esto cierra una puerta (ADR-0010): un pase que deja de servir solo
 * significa que su código ya no abre para ENTRAR. Salir es libre siempre.
 */

/** Los estados de los que no se vuelve. */
export const ESTADOS_CERRADOS: readonly EstadoVisita[] = ['CANCELADA', 'CONSUMIDA', 'EXPIRADA'];

/** Los que todavía pueden abrir (o podrían, si HCT da el código). */
export const ESTADOS_VIVOS: readonly EstadoVisita[] = ['PROGRAMADA', 'ACTIVA'];

export function estaCerrada(estado: EstadoVisita): boolean {
  return ESTADOS_CERRADOS.includes(estado);
}

/**
 * Lo que de verdad es el pase ahora mismo. Un pase vivo cuya hora `hasta` ya
 * pasó está EXPIRADO aunque la fila todavía diga otra cosa: HCT deja de
 * abrir solo a esa hora, y la pantalla no debe ofrecer cancelar algo muerto.
 */
export function estadoEfectivo(
  v: { estado: EstadoVisita; hasta: Date },
  ahora: Date = new Date(),
): EstadoVisita {
  if (ESTADOS_VIVOS.includes(v.estado) && v.hasta.getTime() <= ahora.getTime()) return 'EXPIRADA';
  return v.estado;
}

/**
 * ¿Trae offset explícito («-06:00», «+0530»)? HCT devuelve un pase VACÍO si
 * recibe UTC con «Z» a secas, así que la fecha se reenvía tal como la escribió
 * quien la tecleó, y la que no trae offset se rechaza antes de tocar nada.
 */
export function tieneOffsetLocal(iso: string): boolean {
  return /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?[+-]\d{2}:?\d{2}$/.test(iso.trim());
}
