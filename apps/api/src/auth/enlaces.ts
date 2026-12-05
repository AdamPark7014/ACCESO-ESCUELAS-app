/**
 * Enlaces de un solo uso (invitación y recuperación). Pieza pura: sin Nest, para
 * que Usuarios, Familias y la cuenta del alumno la usen sin depender de
 * `AccesoService`.
 */

/** Lo mínimo de Prisma que hace falta (también sirve la transacción `tx`). */
interface DbConEnlaces {
  tokenAcceso: { updateMany(args: unknown): Promise<{ count: number }> };
}

/**
 * Cierra todo enlace pendiente de una cuenta. Se llama **cada vez que la
 * contraseña cambia por otra vía** (cambio propio, reposición de administración
 * o de familias): un enlace de invitación o de recuperación viejo, olvidado en un
 * buzón, no puede volver a cambiar la contraseña que acaba de fijarse.
 */
export async function revocarEnlaces(
  db: DbConEnlaces,
  usuarioId: string,
  ahora: Date = new Date(),
): Promise<number> {
  const r = await db.tokenAcceso.updateMany({
    where: { usuarioId, usadoEn: null },
    data: { usadoEn: ahora },
  });
  return r.count;
}

/** Cuánto hay que esperar entre una invitación y la siguiente a la misma cuenta. */
export const ESPERA_ENTRE_INVITACIONES_MS = 60_000;

/**
 * Un «reenviar a todas» no vuelve a tocar a quien ya recibió una invitación en esta ventana. Sin ella, con más
 * cuentas que el tope de una tanda, cada pulsación escogía las mismas primeras 200 y las demás no llegaban nunca.
 */
export const ESPERA_ENTRE_LOTES_MS = 60 * 60 * 1000;

/** Tope de cuentas por llamada al reenviar en lote: más se manda en otra tanda. */
export const TOPE_INVITACIONES_POR_LOTE = 200;
