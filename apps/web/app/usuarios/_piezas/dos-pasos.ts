import type { Rol, UsuarioDelPanel } from '../../../lib/api';

/**
 * Quién ve «Restablecer la verificación en dos pasos» en Usuarios.
 *
 * Es el espejo de lo que decide `DosPasosAdminService.restablecer` en la API (que es quien manda y vuelve a comprobar
 * todo): administración del plantel, sobre otra cuenta que sí tiene la verificación, con un motivo escrito. Aquí solo
 * se calcula antes de pintar el botón, para no ofrecer lo que el servidor va a negar.
 *
 * - **Quién:** el rol REAL, no el «como». Un rector o una dirección académica entran a esta pantalla «como»
 *   administración, pero no restablecen: `rolReal` se mira primero. La excepción es la sesión de soporte de la consola
 *   (superadministración con el plantel anclado), la única vía de la plataforma.
 * - **Nadie la suya.** Quien perdió su teléfono se lo pide a otra persona de administración.
 * - **Sin verificación no hay nada que restablecer:** el botón ni aparece.
 */

export const MOTIVO_MINIMO = 10;
export const MOTIVO_MAXIMO = 300;

export interface QuienRestablece {
  id: string;
  rol: Rol;
  /** Solo cuando entra «como» otro rol. */
  rolReal?: Rol | null;
  tenantId?: string | null;
}

export interface ReglaDeRestablecer {
  /** ¿Se pinta el botón? Falso: ni se ofrece (la cuenta no tiene verificación o quien mira no administra). */
  visible: boolean;
  /** ¿Se puede pulsar? Visible y deshabilitado = hay motivo escrito en `porQueNo`. */
  puede: boolean;
  porQueNo: string | null;
}

export function puedeRestablecerDosPasos(
  destino: Pick<UsuarioDelPanel, 'id' | 'rol'> & { totpActivo?: boolean },
  quien: QuienRestablece,
): ReglaDeRestablecer {
  const real = quien.rolReal ?? quien.rol;
  const enSoporte = real === 'SUPER_ADMIN' && Boolean(quien.tenantId);
  const administra = real === 'ADMIN' || enSoporte;
  if (!administra || !destino.totpActivo) return { visible: false, puede: false, porQueNo: null };
  if (destino.id === quien.id) {
    return {
      visible: true,
      puede: false,
      porQueNo: 'Es tu propia cuenta: nadie restablece su propia verificación. Pídeselo a otra persona de administración.',
    };
  }
  if (destino.rol === 'SUPER_ADMIN' && quien.rol !== 'SUPER_ADMIN') {
    return { visible: true, puede: false, porQueNo: 'Solo otro superadministrador puede modificar esta cuenta.' };
  }
  return { visible: true, puede: true, porQueNo: null };
}

/** El motivo que se manda: sin espacios sobrantes y con el largo que acepta la API (10 a 300). */
export function motivoLimpio(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ');
}

export function motivoValido(texto: string): boolean {
  const m = motivoLimpio(texto);
  return m.length >= MOTIVO_MINIMO && m.length <= MOTIVO_MAXIMO;
}
