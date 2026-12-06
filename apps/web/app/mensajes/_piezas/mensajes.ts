/**
 * La lógica pura de una conversación: el estado de cada burbuja, los mensajes que aún no salen, cómo se mezclan con
 * lo que dice el servidor, la validación del compositor y qué hace cada tecla.
 *
 * ── El envío optimista y por qué no duplica ──
 *
 * Al mandar, la burbuja aparece al instante con un `clienteId` (un uuid que pone la pantalla). Si el POST falla —sin
 * señal, doble toque, el servidor tardó— la burbuja se queda en «No se envió» con un botón de reintentar, y el
 * reintento va con EL MISMO `clienteId`: el servidor reconoce el mensaje que ya guardó y lo devuelve en vez de
 * escribir otro. Una burbuja local nunca se confunde con una del servidor: su `id` empieza con `local-` y lleva
 * `local` en `ENVIANDO` o `FALLIDO`.
 */

import { LIMITES_MENSAJE } from '@escuela/dominio';
import type { MensajeDeServidor } from '../../../lib/api-mensajes';

export type EstadoDeMensaje = 'ENVIANDO' | 'FALLIDO' | 'ENVIADO' | 'VISTO';

/** Una burbuja en pantalla: o viene del servidor, o es un envío local que aún no se confirma. */
export interface MensajeEnPantalla extends MensajeDeServidor {
  /** Solo en un envío local: se está mandando o falló. */
  local?: 'ENVIANDO' | 'FALLIDO';
  /** El uuid con el que se manda (y se reintenta) un mensaje local. */
  clienteId?: string;
  /** Solo en un envío fallido: por qué, en palabras de quien lo lee. */
  errorDeEnvio?: string;
}

export const PREFIJO_LOCAL = 'local-';

export const esLocal = (m: Pick<MensajeEnPantalla, 'local'>): boolean => m.local !== undefined;

/** El estado de una burbuja mía; la de la otra persona no lleva estado. */
export function estadoDeMensaje(m: MensajeEnPantalla): EstadoDeMensaje | null {
  if (!m.mio) return null;
  if (m.local === 'ENVIANDO') return 'ENVIANDO';
  if (m.local === 'FALLIDO') return 'FALLIDO';
  return m.leidoEn ? 'VISTO' : 'ENVIADO';
}

export const ETIQUETA_DE_ESTADO: Readonly<Record<EstadoDeMensaje, string>> = Object.freeze({
  ENVIANDO: 'Enviando…',
  FALLIDO: 'No se envió',
  ENVIADO: 'Enviado',
  VISTO: 'Visto',
});

/** Un uuid v4 con lo que haya: `crypto.randomUUID` solo existe en contextos seguros (https y localhost). */
export function nuevoClienteId(
  fuente: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } | undefined = (
    globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }
  ).crypto,
): string {
  if (fuente?.randomUUID) return fuente.randomUUID();
  const b = new Uint8Array(16);
  if (fuente?.getRandomValues) fuente.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** La burbuja local de un mensaje que se está mandando. */
export function mensajeLocal(cuerpo: string, clienteId: string, ahora: Date = new Date()): MensajeEnPantalla {
  return {
    id: `${PREFIJO_LOCAL}${clienteId}`,
    clienteId,
    mio: true,
    cuerpo,
    creadoEn: ahora.toISOString(),
    leidoEn: null,
    local: 'ENVIANDO',
  };
}

/** El envío con ese `clienteId` salió: su burbuja se cambia por la del servidor (sin duplicar si ya estaba). */
export function confirmarEnvio(
  lista: readonly MensajeEnPantalla[],
  clienteId: string,
  delServidor: MensajeDeServidor,
): MensajeEnPantalla[] {
  const sinLocal = lista.filter((m) => m.clienteId !== clienteId);
  if (sinLocal.some((m) => m.id === delServidor.id)) return sinLocal;
  // La del servidor ocupa el lugar de la local: al final, donde estaba.
  return [...sinLocal, delServidor];
}

export function marcarFallido(
  lista: readonly MensajeEnPantalla[],
  clienteId: string,
  motivo: string,
): MensajeEnPantalla[] {
  return lista.map((m) => (m.clienteId === clienteId ? { ...m, local: 'FALLIDO' as const, errorDeEnvio: motivo } : m));
}

export function marcarEnviando(lista: readonly MensajeEnPantalla[], clienteId: string): MensajeEnPantalla[] {
  return lista.map((m) => {
    if (m.clienteId !== clienteId) return m;
    const { errorDeEnvio: _quitado, ...resto } = m;
    return { ...resto, local: 'ENVIANDO' as const };
  });
}

export function descartarLocal(lista: readonly MensajeEnPantalla[], clienteId: string): MensajeEnPantalla[] {
  return lista.filter((m) => m.clienteId !== clienteId);
}

export const hayEnvioEnCurso = (lista: readonly MensajeEnPantalla[]): boolean =>
  lista.some((m) => m.local === 'ENVIANDO');

const instante = (iso: string) => Date.parse(iso);

/**
 * Pone al día la lista con la última página que trajo el servidor (el sondeo de cada pocos segundos).
 *
 * El servidor manda la verdad de lo más reciente; lo que ya se había cargado hacia atrás con «Cargar anteriores» se
 * conserva, y los envíos locales (en curso o fallidos) se quedan al final. `hayMas` solo lo manda el servidor si no
 * hay nada más viejo cargado: si ya se cargaron páginas anteriores, vale lo que sabíamos.
 */
export function fusionarConServidor(
  actuales: readonly MensajeEnPantalla[],
  recientes: readonly MensajeDeServidor[],
  hayMasPrevio: boolean,
  hayMasReciente: boolean,
): { mensajes: MensajeEnPantalla[]; hayMas: boolean } {
  const locales = actuales.filter(esLocal);
  const delServidor = actuales.filter((m) => !esLocal(m));
  const primero = recientes[0];
  const viejos = primero ? delServidor.filter((m) => instante(m.creadoEn) < instante(primero.creadoEn)) : [];
  // Un envío fallido cuyo mensaje el servidor sí guardó (se perdió la respuesta) se verá un momento dos veces: el
  // servidor no manda el `clienteId` de vuelta. Al reintentar con el mismo, `confirmarEnvio` lo reconoce por su id
  // y deja una sola.
  return {
    mensajes: [...viejos, ...recientes, ...locales],
    hayMas: viejos.length > 0 ? hayMasPrevio : hayMasReciente,
  };
}

/** Antepone una página más vieja sin repetir ninguno. */
export function anteponerAnteriores(
  actuales: readonly MensajeEnPantalla[],
  anteriores: readonly MensajeDeServidor[],
): MensajeEnPantalla[] {
  const ids = new Set(actuales.map((m) => m.id));
  return [...anteriores.filter((m) => !ids.has(m.id)), ...actuales];
}

/** El id del mensaje más antiguo que ya tengo del servidor: el ancla de «Cargar anteriores». */
export function idMasAntiguo(lista: readonly MensajeEnPantalla[]): string | null {
  return lista.find((m) => !esLocal(m))?.id ?? null;
}

/** ¿Hay mensajes de la otra persona que aún no marqué como leídos? */
export const hayPorLeer = (lista: readonly MensajeEnPantalla[]): boolean =>
  lista.some((m) => !m.mio && !m.leidoEn && !esLocal(m));

/** Marca como leídos (localmente) los de la otra persona, después de avisar al servidor. */
export function marcarLeidosLocalmente(lista: readonly MensajeEnPantalla[], ahora: Date = new Date()): MensajeEnPantalla[] {
  const iso = ahora.toISOString();
  return lista.map((m) => (!m.mio && !m.leidoEn ? { ...m, leidoEn: iso } : m));
}

export const quitarMensaje = (lista: readonly MensajeEnPantalla[], id: string): MensajeEnPantalla[] =>
  lista.filter((m) => m.id !== id);

/* ── El compositor ─────────────────────────────────────────────────────── */

export interface ValidacionDeTexto {
  valido: boolean;
  /** Por qué no se puede mandar (o `null` si se puede). Se enseña junto al botón. */
  motivo: string | null;
  /** Caracteres escritos. */
  largo: number;
  /** Cuántos caben aún (negativo si se pasó). */
  restantes: number;
}

/** El servidor recorta los espacios de las orillas y rechaza lo vacío y lo que pasa de 2000. */
export function validarMensaje(texto: string, maximo: number = LIMITES_MENSAJE.cuerpo): ValidacionDeTexto {
  const limpio = texto.trim();
  const restantes = maximo - limpio.length;
  if (limpio.length === 0) {
    return { valido: false, motivo: 'Escribe un mensaje para poder enviarlo.', largo: texto.length, restantes: maximo };
  }
  if (restantes < 0) {
    return {
      valido: false,
      motivo: `El mensaje pasa de ${maximo} caracteres: quita ${-restantes}.`,
      largo: texto.length,
      restantes,
    };
  }
  return { valido: true, motivo: null, largo: texto.length, restantes };
}

/**
 * Qué hace una tecla en el compositor: Enter manda, Shift+Enter baja de renglón. Mientras un teclado de método de
 * entrada (japonés, chino, el corrector del teléfono) compone una palabra, Enter la confirma y no manda nada.
 */
export function accionDeTecla(e: { key: string; shiftKey: boolean; isComposing?: boolean }): 'ENVIAR' | 'NADA' {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return 'NADA';
  return 'ENVIAR';
}

/** El mensaje de un reporte: 1 a 1000 caracteres. */
export function validarReporte(texto: string, maximo: number): ValidacionDeTexto {
  const limpio = texto.trim();
  const restantes = maximo - limpio.length;
  if (limpio.length === 0) {
    return { valido: false, motivo: 'Cuéntale a la dirección qué pasó.', largo: texto.length, restantes: maximo };
  }
  if (restantes < 0) {
    return {
      valido: false,
      motivo: `El reporte pasa de ${maximo} caracteres: quita ${-restantes}.`,
      largo: texto.length,
      restantes,
    };
  }
  return { valido: true, motivo: null, largo: texto.length, restantes };
}
