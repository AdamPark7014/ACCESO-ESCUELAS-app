/**
 * Verificación en dos pasos (TOTP): el cliente de la API y las piezas puras que usan las pantallas.
 *
 * Pantallas: `/cuenta/dos-pasos` (alta guiada y códigos de respaldo), `/verificar` (el código al entrar) y el diálogo
 * «Restablecer» de Usuarios. Todo lo que decide una regla (quién la exige, quién restablece) vive en la API; aquí solo
 * se pregunta y se cuenta.
 */
import { BASE, ErrorApi, pedir, sesion } from './api';
import { esRutaPublica } from './rutas-publicas';

export interface EstadoDosPasos {
  activo: boolean;
  /** Códigos de respaldo que todavía no se han usado. */
  respaldoRestantes: number;
  /** El plantel la exige para el rol de esta cuenta (`DOS_PASOS_OBLIGATORIO` encendida): no se ofrece «ahora no». */
  obligatorio: boolean;
  /** «Mi cuenta» la ofrece: roles de oficina y dirección, o quien ya la tiene. Las familias y los alumnos no (apps móviles). */
  disponible: boolean;
}

export interface InicioDosPasos {
  /** La clave para escribirla a mano en la aplicación. */
  secreto: string;
  /** La dirección `otpauth://` que se dibuja como código QR. */
  otpauth: string;
}

export const dosPasos = {
  estado: () => pedir<EstadoDosPasos>('/auth/2fa/estado'),

  /** Genera una clave nueva (todavía inactiva). Repetirlo antes de confirmar reemplaza la anterior. */
  iniciar: () => pedir<InicioDosPasos>('/auth/2fa/iniciar', { method: 'POST' }),

  /**
   * Activa con el código de la app. Cierra las demás sesiones: el servidor entrega un token nuevo para ESTA y los
   * 10 códigos de respaldo, que no se vuelven a poder leer.
   */
  async confirmar(codigo: string) {
    const r = await pedir<{ activo: true; codigosRespaldo: string[]; accessToken: string }>('/auth/2fa/confirmar', {
      method: 'POST',
      body: JSON.stringify({ codigo }),
    });
    sesion.guardar(r.accessToken);
    return { codigosRespaldo: r.codigosRespaldo };
  },

  /** Códigos de respaldo nuevos; los anteriores dejan de servir. Pide el código vigente de la app. */
  regenerar: (codigo: string) =>
    pedir<{ codigosRespaldo: string[] }>('/auth/2fa/respaldo/regenerar', {
      method: 'POST',
      body: JSON.stringify({ codigo }),
    }),

  /** Administración quita la verificación de otra cuenta. El motivo es obligatorio y queda en la bitácora. */
  restablecerDeOtra: (tenantId: string, usuarioId: string, motivo: string) =>
    pedir<{ ok: true }>(`/tenants/${tenantId}/usuarios/${usuarioId}/dos-pasos/restablecer`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),
};

// ── El desafío del login ─────────────────────────────────────────────────────

const LLAVE_DESAFIO = 'dosPasos.desafio';
const LLAVE_DESTINO = 'dosPasos.destino';

/**
 * A dónde volver después del segundo paso: la ruta interna donde la persona estaba cuando le pidieron entrar. Nunca una
 * dirección de otro sitio (`//otro.com`, `https://…`) ni una pantalla pública: eso sería un redirector abierto.
 */
export function destinoSeguro(ruta: string | null | undefined): string {
  if (!ruta || ruta.length > 300) return '/';
  if (!ruta.startsWith('/') || ruta.startsWith('//') || [...ruta].some((c) => c === String.fromCharCode(92) || c.charCodeAt(0) < 32)) return '/';
  if (esRutaPublica(ruta.split(/[?#]/)[0])) return '/';
  return ruta;
}

/**
 * El desafío (5 minutos) vive en `sessionStorage`: sobrevive a recargar `/verificar` y se va al cerrar la pestaña.
 * Por sí solo no abre sesión; solo permite intentar códigos, con el freno de intentos de la cuenta.
 */
export const desafio = {
  guardar(d: string, destino?: string) {
    window.sessionStorage.setItem(LLAVE_DESAFIO, d);
    window.sessionStorage.setItem(LLAVE_DESTINO, destinoSeguro(destino));
  },
  leer: () => window.sessionStorage.getItem(LLAVE_DESAFIO),
  destino: () => destinoSeguro(window.sessionStorage.getItem(LLAVE_DESTINO)),
  borrar() {
    window.sessionStorage.removeItem(LLAVE_DESAFIO);
    window.sessionStorage.removeItem(LLAVE_DESTINO);
  },
};

export type SegundoPaso = { codigo: string } | { respaldo: string };

/**
 * POST /auth/2fa/verificar. No pasa por `pedir`: ahí un 401 significa «tu sesión expiró» y borra el token, y aquí un
 * 401 es «ese código no coincide» o «pasaron los 5 minutos», que la persona tiene que poder leer.
 */
export async function verificarSegundoPaso(desafioJwt: string, paso: SegundoPaso) {
  const res = await fetch(`${BASE}/auth/2fa/verificar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ desafio: desafioJwt, ...paso }),
    cache: 'no-store',
  });
  const cuerpo = (await res.json().catch(() => ({}))) as { message?: unknown; accessToken?: string; respaldoRestantes?: number };
  if (!res.ok) {
    const texto = Array.isArray(cuerpo.message) ? cuerpo.message.join('. ') : String(cuerpo.message ?? `HTTP ${res.status}`);
    throw new ErrorApi(res.status, texto, cuerpo);
  }
  return cuerpo as { accessToken: string; respaldoRestantes?: number };
}

/** Qué decirle a la persona cuando el segundo paso falla. Sin jerga y sin culparla. */
export function mensajeDelSegundoPaso(error: unknown, conRespaldo: boolean): { texto: string; desafioVencido: boolean } {
  if (error instanceof ErrorApi) {
    if (/venci|inválido/i.test(error.message) && /desaf/i.test(error.message)) {
      return { texto: 'Pasaron más de 5 minutos. Vuelve a escribir tu correo y tu contraseña.', desafioVencido: true };
    }
    if (error.status === 401) {
      return {
        texto: conRespaldo
          ? 'Ese código de respaldo no sirve: está mal escrito o ya lo usaste. Cada uno sirve una sola vez.'
          : 'Ese número no coincide. Escribe el que se ve ahora en tu aplicación: cambia cada 30 segundos.',
        desafioVencido: false,
      };
    }
    if (error.status === 403) {
      return {
        texto: 'Tu cuenta quedó bloqueada unos minutos por tantos intentos. Espera 15 minutos y vuelve a entrar.',
        desafioVencido: false,
      };
    }
    if (error.status === 429) {
      return { texto: 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.', desafioVencido: false };
    }
  }
  return { texto: 'No pudimos comprobarlo. Revisa tu conexión y vuelve a intentar.', desafioVencido: false };
}

/**
 * Qué decirle cuando falla el código al ACTIVAR o al pedir códigos nuevos (el servidor contesta 400 con el motivo, 403 si
 * la cuenta quedó bloqueada y 429 por el freno de la ruta). `null`: no es un caso conocido y la pantalla usa `EstadoError`.
 */
export function mensajeDelCodigoDeLaApp(error: unknown): string | null {
  if (!(error instanceof ErrorApi)) return null;
  if (error.status === 400 && error.message) return error.message;
  if (error.status === 403) return 'Tu cuenta quedó bloqueada unos minutos por tantos intentos. Espera 15 minutos y vuelve a probar.';
  if (error.status === 429) return 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.';
  return null;
}

// ── Piezas puras ─────────────────────────────────────────────────────────────

/** Solo los números, máximo 6: lo que queda si pegan «123 456» o la app agrega espacios. */
export function soloSeisNumeros(texto: string): string {
  return texto.replace(/\D/g, '').slice(0, 6);
}

/** La clave en bloques de 4 para leerla y escribirla a mano: `ABCD EFGH IJKL…`. */
export function agruparClave(secreto: string): string {
  return secreto.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * Lo que la persona escribe en «código de respaldo», puesto en forma: mayúsculas, sin espacios ni símbolos raros y
 * con el guion en medio (`K7M2P-9XQ4T`). Acepta que peguen el código con o sin guion.
 */
export function formaDeCodigoRespaldo(texto: string): string {
  const limpio = texto.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return limpio.length > 5 ? `${limpio.slice(0, 5)}-${limpio.slice(5)}` : limpio;
}

export const esCodigoRespaldoCompleto = (texto: string): boolean => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(formaDeCodigoRespaldo(texto));

/** El archivo que se descarga con los códigos: claro de qué cuenta son y que cada uno sirve una vez. */
export function textoDeCodigosRespaldo(codigos: string[], correo: string, fecha: Date): string {
  const dia = fecha.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  return [
    'CÓDIGOS DE RESPALDO — verificación en dos pasos',
    `Cuenta: ${correo}`,
    `Generados el ${dia}`,
    '',
    'Si pierdes tu teléfono, cada uno de estos códigos te deja entrar UNA vez.',
    'Guárdalos en un lugar seguro, lejos de tu contraseña. Quien los tenga puede entrar a tu cuenta.',
    '',
    ...codigos.map((c, i) => `${String(i + 1).padStart(2, ' ')}.  ${c}`),
    '',
  ].join('\r\n');
}
