import { sign } from 'node:crypto';
import { TOPE_DE_ESPERA_MS, type ContenidoPush, type ResultadoPorTelefono } from './push-comun';

const URL_DE_TOKEN = 'https://oauth2.googleapis.com/token';
const PERMISO = 'https://www.googleapis.com/auth/firebase.messaging';

/** El canal de notificaciones que crea la app Android al arrancar (`Notificaciones.CANAL`). */
export const CANAL_ANDROID = 'avisos_escuela';

export type CuentaDeServicio = { project_id: string; client_email: string; private_key: string };

/** Lee `FCM_CUENTA_DE_SERVICIO`: el JSON de la cuenta de servicio de Firebase, en base64. `null` si no se entiende. */
export function leerCuentaDeServicio(valor: string): CuentaDeServicio | null {
  try {
    const c = JSON.parse(Buffer.from(valor, 'base64').toString('utf8')) as Partial<CuentaDeServicio>;
    return c.project_id && c.client_email && c.private_key ? (c as CuentaDeServicio) : null;
  } catch {
    return null;
  }
}

/**
 * Firebase Cloud Messaging, API HTTP v1, sin SDK: un `POST` por teléfono con un token de Google que dura una hora.
 *
 * El teléfono se nombra con `fid` (el id de instalación de Firebase) y no con `token`: Google retiró los tokens de
 * registro y la app Android ya solo da el FID (`FirebaseMessagingService.onRegistered`).
 * https://firebase.google.com/docs/cloud-messaging/migrate/tokens-to-fids
 */
export class ClienteFcm {
  private token: { cuenta: string; valor: string; venceEn: number } | null = null;

  constructor(
    private readonly http: typeof fetch,
    private readonly ahora: () => number = Date.now,
  ) {}

  async enviar(cuenta: CuentaDeServicio, fid: string, c: ContenidoPush): Promise<ResultadoPorTelefono> {
    try {
      const token = await this.tokenDeAcceso(cuenta);
      const res = await this.http(`https://fcm.googleapis.com/v1/projects/${cuenta.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: mensajeFcm(fid, c, this.ahora()) }),
        signal: AbortSignal.timeout(TOPE_DE_ESPERA_MS),
      });
      if (res.ok) return { estado: 'entregado' };

      const texto = await res.text().catch(() => '');
      const codigo = codigoDeError(texto);
      const error = `Notificación (Android) HTTP ${res.status}${codigo ? ` ${codigo}` : ''}`;
      // La app se desinstaló o el FID ya no existe: ese teléfono se retira.
      if (codigo === 'UNREGISTERED') return { estado: 'muerto' };
      if (res.status === 401) {
        this.token = null;
        return { estado: 'temporal', error };
      }
      return { estado: res.status === 429 || res.status >= 500 ? 'temporal' : 'permanente', error };
    } catch (err) {
      if (err instanceof ErrorDeCuenta) return { estado: 'permanente', error: err.message };
      return { estado: 'temporal', error: `Notificación (Android): ${err instanceof Error ? err.message : 'error de red'}` };
    }
  }

  private async tokenDeAcceso(cuenta: CuentaDeServicio): Promise<string> {
    const ahora = this.ahora();
    if (this.token?.cuenta === cuenta.client_email && this.token.venceEn > ahora) return this.token.valor;

    const seg = Math.floor(ahora / 1000);
    const cabeza = enBase64Url({ alg: 'RS256', typ: 'JWT' });
    const cuerpo = enBase64Url({ iss: cuenta.client_email, scope: PERMISO, aud: URL_DE_TOKEN, iat: seg, exp: seg + 3600 });
    let firma: string;
    try {
      firma = sign('RSA-SHA256', Buffer.from(`${cabeza}.${cuerpo}`), cuenta.private_key).toString('base64url');
    } catch {
      throw new ErrorDeCuenta('FCM_CUENTA_DE_SERVICIO trae una llave privada que no se puede leer.');
    }
    const res = await this.http(URL_DE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${cabeza}.${cuerpo}.${firma}`,
      }).toString(),
      signal: AbortSignal.timeout(TOPE_DE_ESPERA_MS),
    });
    if (!res.ok) {
      // 400/401: la cuenta se borró o la llave se revocó. No se arregla reintentando.
      if (res.status < 500 && res.status !== 429) {
        throw new ErrorDeCuenta(`Google no aceptó FCM_CUENTA_DE_SERVICIO (HTTP ${res.status}).`);
      }
      throw new Error(`Google no dio el token (HTTP ${res.status})`);
    }
    const r = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!r.access_token) throw new Error('Google contestó sin token');
    // Cinco minutos antes de que venza, para no mandar con uno que caduca en el camino.
    this.token = {
      cuenta: cuenta.client_email,
      valor: r.access_token,
      venceEn: ahora + Math.max(60, (r.expires_in ?? 3600) - 300) * 1000,
    };
    return r.access_token;
  }
}

class ErrorDeCuenta extends Error {}

export function mensajeFcm(fid: string, c: ContenidoPush, ahora: number) {
  const vida = c.caducaEn ? Math.max(0, Math.floor((c.caducaEn.getTime() - ahora) / 1000)) : null;
  return {
    fid,
    notification: { title: c.titulo, body: c.cuerpo },
    // Lo que la app necesita para abrir el aviso; nada que no esté ya en el texto.
    data: { tipo: c.tipo, ...(c.avisoId ? { avisoId: c.avisoId } : {}) },
    android: {
      priority: 'HIGH',
      // Un teléfono apagado no recibe horas después un «ya está en la escuela» que ya caducó.
      ...(vida !== null ? { ttl: `${vida}s` } : {}),
      notification: {
        channel_id: CANAL_ANDROID,
        // El mismo aviso repetido reemplaza al anterior en vez de apilarse.
        ...(c.avisoId ? { tag: c.avisoId } : {}),
        // Con «ocultar contenido» en la pantalla de bloqueo, el nombre del niño no se ve.
        visibility: 'PRIVATE',
      },
    },
  };
}

function codigoDeError(texto: string): string | null {
  try {
    const e = (JSON.parse(texto) as { error?: { status?: string; details?: { errorCode?: string }[] } }).error;
    return e?.details?.find((d) => d.errorCode)?.errorCode ?? e?.status ?? null;
  } catch {
    return null;
  }
}

function enBase64Url(v: unknown): string {
  return Buffer.from(JSON.stringify(v)).toString('base64url');
}
