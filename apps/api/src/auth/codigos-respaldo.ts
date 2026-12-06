/**
 * Códigos de respaldo de la verificación en dos pasos: lo que se usa cuando el teléfono no está.
 *
 * - Se generan al activar (10) y al regenerar; se enseñan UNA vez, en claro, y de ahí en adelante
 *   solo existe su huella.
 * - Cada uno sirve una sola vez (`usadoEn`).
 * - 10 letras y números de un alfabeto sin confusiones (sin 0/O, 1/I/L): unos 49 bits cada uno, que a
 *   mano se escriben bien y a fuerza bruta no se adivinan con el freno de intentos de la cuenta.
 * - La huella es un HMAC-SHA-256 con una llave derivada de `JWT_SECRET` (como el cifrado del secreto
 *   TOTP): quien robe un respaldo de la base no puede sacar los códigos probando combinaciones.
 */
import { createHmac, hkdfSync, randomInt } from 'node:crypto';

export const CODIGOS_DE_RESPALDO = 10;
const LARGO = 10;
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** `K7M2P-9XQ4T`: dos mitades de cinco para dictarlo o copiarlo sin perderse. */
export function formatearCodigoRespaldo(crudo: string): string {
  return `${crudo.slice(0, LARGO / 2)}-${crudo.slice(LARGO / 2)}`;
}

export function nuevoCodigoRespaldo(): string {
  let crudo = '';
  for (let i = 0; i < LARGO; i++) crudo += ALFABETO[randomInt(ALFABETO.length)];
  return formatearCodigoRespaldo(crudo);
}

/** Diez códigos distintos entre sí. */
export function nuevosCodigosRespaldo(cantidad = CODIGOS_DE_RESPALDO): string[] {
  const salida = new Set<string>();
  while (salida.size < cantidad) salida.add(nuevoCodigoRespaldo());
  return [...salida];
}

/**
 * Lo que la persona escribió, listo para compararse: sin guiones ni espacios y en mayúsculas.
 * Devuelve `null` si no tiene la forma de un código de respaldo (para no gastar un intento en basura
 * ni confundirlo con el código de seis números de la app).
 */
export function normalizarCodigoRespaldo(texto: unknown): string | null {
  if (typeof texto !== 'string' || texto.length > 40) return null;
  const limpio = texto.replace(/[\s-]/g, '').toUpperCase();
  if (limpio.length !== LARGO) return null;
  for (const c of limpio) if (!ALFABETO.includes(c)) return null;
  return limpio;
}

function llave(jwtSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', jwtSecret, 'acceso-escuelas', 'respaldo-v1', 32));
}

/** La huella que se guarda. El código ya viene normalizado (`normalizarCodigoRespaldo`). */
export function huellaDeCodigoRespaldo(normalizado: string, jwtSecret: string): string {
  return createHmac('sha256', llave(jwtSecret)).update(normalizado).digest('hex');
}
