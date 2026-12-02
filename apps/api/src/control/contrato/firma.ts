// COPIA del contrato /control/v1 de la consola central de Zynora
// (repo ZYNORA-CONSOLA-app, packages/contrato/src/firma.ts, commit ae68cc3).
// No se edita aquí: se cambia allá y se vuelve a copiar.
/**
 * Firmas entre la consola y cada SaaS (Ed25519, solo `node:crypto`).
 *
 * Quien manda firma una línea canónica con método, ruta, hora, un nonce y el
 * sha256 del cuerpo. Quien recibe guarda solo la llave PÚBLICA del otro lado,
 * rechaza lo que tenga más de 5 minutos de diferencia y lo que repita nonce.
 * No hay sesiones de usuario ni secretos compartidos entre máquinas.
 *
 * - La consola firma comandos con su llave (una por ambiente) y cada SaaS
 *   guarda la pública.
 * - Cada SaaS firma sus eventos con su propia llave; la consola guarda la
 *   pública en el registro del producto.
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';

export const CABECERAS = {
  llave: 'x-zynora-llave',
  hora: 'x-zynora-hora',
  nonce: 'x-zynora-nonce',
  firma: 'x-zynora-firma',
} as const;

export const TOLERANCIA_MS = 5 * 60 * 1000;

export interface Peticion {
  metodo: string;
  /** Ruta con su query, tal cual se manda: `/control/v1/clientes?cursor=x`. */
  ruta: string;
  /** Cuerpo exacto en texto ('' si no hay). Se firma el texto, no el objeto. */
  cuerpo: string;
}

export interface ParDeLlaves {
  /** PEM PKCS#8. Nunca sale del lado que firma. */
  privada: string;
  /** PEM SPKI. Es lo que se registra en el otro lado. */
  publica: string;
}

export function generarLlaves(): ParDeLlaves {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privada: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publica: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

/** Huella corta de una llave pública, para nombrarla en la cabecera. */
export function huella(publicaPem: string): string {
  const der = createPublicKey(publicaPem).export({ type: 'spki', format: 'der' });
  return createHash('sha256').update(der).digest('base64url').slice(0, 16);
}

export function lineaCanonica(p: Peticion, hora: string, nonce: string): string {
  const cuerpo = createHash('sha256').update(p.cuerpo, 'utf8').digest('hex');
  return ['zynora-v1', p.metodo.toUpperCase(), p.ruta, hora, nonce, cuerpo].join('\n');
}

/** Cabeceras firmadas para una petición. */
export function firmar(
  p: Peticion,
  privadaPem: string,
  idLlave: string,
  ahora: number = Date.now(),
): Record<string, string> {
  const hora = String(ahora);
  const nonce = randomBytes(16).toString('base64url');
  const firma = sign(null, Buffer.from(lineaCanonica(p, hora, nonce)), createPrivateKey(privadaPem));
  return {
    [CABECERAS.llave]: idLlave,
    [CABECERAS.hora]: hora,
    [CABECERAS.nonce]: nonce,
    [CABECERAS.firma]: firma.toString('base64url'),
  };
}

/**
 * Recuerda nonces vistos. En memoria para una sola instancia; en producción
 * con varias réplicas va en Redis o en la base (misma interfaz).
 */
export interface AlmacenNonces {
  /** true si el nonce era nuevo y quedó guardado; false si ya existía. */
  registrar(nonce: string, venceEn: number): boolean | Promise<boolean>;
}

export class NoncesEnMemoria implements AlmacenNonces {
  private vistos = new Map<string, number>();
  registrar(nonce: string, venceEn: number): boolean {
    const ahora = Date.now();
    if (this.vistos.size > 10_000) {
      for (const [n, v] of this.vistos) if (v < ahora) this.vistos.delete(n);
    }
    const previo = this.vistos.get(nonce);
    if (previo !== undefined && previo >= ahora) return false;
    this.vistos.set(nonce, venceEn);
    return true;
  }
}

export type MotivoRechazo = 'sin-firma' | 'llave-desconocida' | 'hora-fuera' | 'repetida' | 'firma-invalida';

export type Verificacion = { ok: true; idLlave: string } | { ok: false; motivo: MotivoRechazo };

/**
 * Verifica una petición entrante. `llaves` = llaves públicas aceptadas por id
 * (dos durante una rotación). Las cabeceras se leen sin importar mayúsculas.
 */
export async function verificar(
  p: Peticion,
  cabeceras: Record<string, string | string[] | undefined>,
  llaves: Record<string, string>,
  nonces: AlmacenNonces,
  ahora: number = Date.now(),
): Promise<Verificacion> {
  const h = (n: string) => {
    const v = Object.entries(cabeceras).find(([k]) => k.toLowerCase() === n)?.[1];
    return Array.isArray(v) ? v[0] : v;
  };
  const idLlave = h(CABECERAS.llave);
  const hora = h(CABECERAS.hora);
  const nonce = h(CABECERAS.nonce);
  const firma = h(CABECERAS.firma);
  if (!idLlave || !hora || !nonce || !firma) return { ok: false, motivo: 'sin-firma' };
  const publica = Object.prototype.hasOwnProperty.call(llaves, idLlave) ? llaves[idLlave] : undefined;
  if (!publica) return { ok: false, motivo: 'llave-desconocida' };
  const t = Number(hora);
  if (!/^\d{1,16}$/.test(hora) || Math.abs(ahora - t) > TOLERANCIA_MS) return { ok: false, motivo: 'hora-fuera' };
  let valida = false;
  try {
    valida = verify(null, Buffer.from(lineaCanonica(p, hora, nonce)), createPublicKey(publica), Buffer.from(firma, 'base64url'));
  } catch {
    valida = false;
  }
  if (!valida) return { ok: false, motivo: 'firma-invalida' };
  // El nonce se registra solo con firma válida: nadie puede quemar nonces ajenos.
  if (!(await nonces.registrar(`${idLlave}:${nonce}`, t + TOLERANCIA_MS))) return { ok: false, motivo: 'repetida' };
  return { ok: true, idLlave };
}
