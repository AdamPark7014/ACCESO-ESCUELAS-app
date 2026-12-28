import { sign } from 'node:crypto';
import { connect, type ClientHttp2Session } from 'node:http2';
import { TOPE_DE_ESPERA_MS, type ContenidoPush, type ResultadoPorTelefono } from './push-comun';

export type LlaveApns = {
  /** El `.p8` de Apple, en PEM. */
  llave: string;
  llaveId: string;
  equipoId: string;
  /** El identificador de la app: `mx.accesoescuelas.movil`. */
  appId: string;
  servidor: string;
};

export const SERVIDOR_APNS = {
  produccion: 'https://api.push.apple.com',
  /** Solo para apps instaladas desde Xcode; TestFlight y App Store usan `produccion`. */
  pruebas: 'https://api.sandbox.push.apple.com',
} as const;

/** Apple rechaza un token de más de 60 min y castiga renovarlo antes de 20. */
const VIDA_DEL_TOKEN_MS = 45 * 60_000;

/**
 * Apple Push Notification service, directo por HTTP/2 y sin Firebase en el iPhone: la app de iOS no lleva paquetes
 * externos (ver `ios/project.yml`) y Firebase pediría de todos modos esta misma llave `.p8`.
 */
export class ClienteApns {
  private sesion: { servidor: string; cliente: ClientHttp2Session } | null = null;
  private token: { llaveId: string; valor: string; venceEn: number } | null = null;

  constructor(private readonly ahora: () => number = Date.now) {}

  async enviar(k: LlaveApns, token: string, c: ContenidoPush): Promise<ResultadoPorTelefono> {
    let autorizacion: string;
    try {
      autorizacion = this.tokenDeProveedor(k);
    } catch {
      return { estado: 'permanente', error: 'APNS_LLAVE no es una llave .p8 que se pueda leer.' };
    }
    try {
      const { estado, cuerpo } = await this.pedir(k.servidor, {
        ':method': 'POST',
        ':path': `/3/device/${encodeURIComponent(token)}`,
        authorization: `bearer ${autorizacion}`,
        'apns-topic': k.appId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        ...(c.caducaEn ? { 'apns-expiration': String(Math.floor(c.caducaEn.getTime() / 1000)) } : {}),
        // El mismo aviso repetido reemplaza al anterior (tope de Apple: 64 bytes).
        ...(c.avisoId ? { 'apns-collapse-id': c.avisoId.slice(0, 64) } : {}),
      }, JSON.stringify(cargaApns(c)));
      if (estado === 200) return { estado: 'entregado' };

      const motivo = motivoDe(cuerpo);
      // 410 = desinstalada. `BadDeviceToken` = token que Apple no reconoce; si la app sigue ahí se vuelve a registrar
      // sola al abrirse.
      if (estado === 410 || motivo === 'BadDeviceToken') return { estado: 'muerto' };
      const error = `Notificación (iPhone) HTTP ${estado}${motivo ? ` ${motivo}` : ''}`;
      if (motivo === 'ExpiredProviderToken') {
        this.token = null;
        return { estado: 'temporal', error };
      }
      return { estado: estado === 429 || estado >= 500 ? 'temporal' : 'permanente', error };
    } catch (err) {
      return { estado: 'temporal', error: `Notificación (iPhone): ${err instanceof Error ? err.message : 'error de red'}` };
    }
  }

  cerrar(): void {
    this.sesion?.cliente.close();
    this.sesion = null;
  }

  private tokenDeProveedor(k: LlaveApns): string {
    const ahora = this.ahora();
    if (this.token?.llaveId === k.llaveId && this.token.venceEn > ahora) return this.token.valor;
    const cabeza = enBase64Url({ alg: 'ES256', kid: k.llaveId });
    const cuerpo = enBase64Url({ iss: k.equipoId, iat: Math.floor(ahora / 1000) });
    const firma = sign('sha256', Buffer.from(`${cabeza}.${cuerpo}`), { key: k.llave, dsaEncoding: 'ieee-p1363' });
    const valor = `${cabeza}.${cuerpo}.${firma.toString('base64url')}`;
    this.token = { llaveId: k.llaveId, valor, venceEn: ahora + VIDA_DEL_TOKEN_MS };
    return valor;
  }

  /** Una sola conexión para todos los envíos: Apple trata abrir y cerrar muchas como un ataque. */
  private conexion(servidor: string): ClientHttp2Session {
    const viva = this.sesion;
    if (viva && viva.servidor === servidor && !viva.cliente.closed && !viva.cliente.destroyed) return viva.cliente;
    viva?.cliente.close();
    const cliente = connect(servidor);
    const soltar = () => {
      if (this.sesion?.cliente === cliente) this.sesion = null;
    };
    // Sin este oyente un corte de red tumbaría el proceso; el error de cada envío lo cuenta su propia petición.
    cliente.on('error', soltar);
    cliente.on('goaway', soltar);
    cliente.on('close', soltar);
    cliente.unref();
    this.sesion = { servidor, cliente };
    return cliente;
  }

  private pedir(
    servidor: string,
    cabeceras: Record<string, string>,
    carga: string,
  ): Promise<{ estado: number; cuerpo: string }> {
    return new Promise((resolver, rechazar) => {
      const peticion = this.conexion(servidor).request(cabeceras);
      let estado = 0;
      let cuerpo = '';
      peticion.setEncoding('utf8');
      peticion.setTimeout(TOPE_DE_ESPERA_MS, () => {
        // La conexión puede estar muerta sin que nadie avisara: la siguiente petición abre otra.
        this.sesion?.cliente.destroy();
        this.sesion = null;
        rechazar(new Error('Apple no contestó a tiempo'));
      });
      peticion.on('response', (h) => {
        estado = Number(h[':status'] ?? 0);
      });
      peticion.on('data', (t: string) => {
        cuerpo += t;
      });
      peticion.on('error', rechazar);
      peticion.on('close', () => (estado ? resolver({ estado, cuerpo }) : rechazar(new Error('Apple cerró la conexión'))));
      peticion.end(carga);
    });
  }
}

export function cargaApns(c: ContenidoPush) {
  return {
    aps: { alert: { title: c.titulo, body: c.cuerpo }, sound: 'default' },
    tipo: c.tipo,
    ...(c.avisoId ? { avisoId: c.avisoId } : {}),
  };
}

function motivoDe(cuerpo: string): string | null {
  try {
    return (JSON.parse(cuerpo) as { reason?: string }).reason ?? null;
  } catch {
    return null;
  }
}

function enBase64Url(v: unknown): string {
  return Buffer.from(JSON.stringify(v)).toString('base64url');
}
