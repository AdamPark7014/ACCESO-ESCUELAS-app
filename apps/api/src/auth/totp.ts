/**
 * TOTP (RFC 6238, SHA-1, 6 dígitos, 30 s) con `node:crypto`, sin
 * dependencias. Lo leen Google Authenticator, Microsoft Authenticator,
 * 1Password y cualquier app compatible.
 *
 * El secreto se guarda cifrado (AES-256-GCM) con una llave derivada de
 * `JWT_SECRET` por HKDF: quien lea un respaldo de la base no puede generar
 * códigos.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(buf: Buffer): string {
  let bits = 0;
  let valor = 0;
  let salida = '';
  for (const byte of buf) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += B32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += B32[(valor << (5 - bits)) & 31];
  return salida;
}

export function desdeBase32(texto: string): Buffer {
  const limpio = texto.replace(/=+$/, '').toUpperCase().replace(/\s/g, '');
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const c of limpio) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error('base32 inválido');
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function nuevoSecreto(): string {
  return base32(randomBytes(20));
}

export function codigoEn(secreto: string, instanteMs: number, paso = 30): string {
  const contador = Math.floor(instanteMs / 1000 / paso);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(contador));
  const hmac = createHmac('sha1', desdeBase32(secreto)).update(buf).digest();
  const desfase = hmac[hmac.length - 1] & 0x0f;
  const num =
    ((hmac[desfase] & 0x7f) << 24) |
    (hmac[desfase + 1] << 16) |
    (hmac[desfase + 2] << 8) |
    hmac[desfase + 3];
  return String(num % 1_000_000).padStart(6, '0');
}

/** Acepta el código del paso actual y el de un paso antes o después (relojes desfasados). */
export function verificarCodigo(secreto: string, codigo: string, ahoraMs = Date.now()): boolean {
  const limpio = (codigo ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(limpio)) return false;
  for (const delta of [-1, 0, 1]) {
    const esperado = Buffer.from(codigoEn(secreto, ahoraMs + delta * 30_000));
    if (timingSafeEqual(esperado, Buffer.from(limpio))) return true;
  }
  return false;
}

export function uriOtpauth(secreto: string, cuenta: string, emisor = 'ACCESO-ESCUELAS'): string {
  const etiqueta = encodeURIComponent(`${emisor}:${cuenta}`);
  return `otpauth://totp/${etiqueta}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;
}

function llave(jwtSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', jwtSecret, 'acceso-escuelas', 'totp-v1', 32));
}

export function cifrar(secreto: string, jwtSecret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', llave(jwtSecret), iv);
  const datos = Buffer.concat([c.update(secreto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), datos.toString('base64')].join('.');
}

export function descifrar(guardado: string, jwtSecret: string): string {
  const [v, iv, tag, datos] = guardado.split('.');
  if (v !== 'v1') throw new Error('formato de secreto desconocido');
  const d = createDecipheriv('aes-256-gcm', llave(jwtSecret), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
}
