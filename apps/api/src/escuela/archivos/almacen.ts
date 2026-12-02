import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/**
 * Fase 2 — dónde viven los archivos de las entregas.
 *
 * Decisión de Adam (01-12-2026): se guardan archivos de menores, cifrados,
 * en MinIO del Hetzner, y se borran al cerrar el ciclo más un año.
 *
 *  · Se cifran aquí, antes de salir de la API (AES-256-GCM, llave HKDF de
 *    `ARCHIVOS_CLAVE`). MinIO o el disco solo ven bytes ilegibles, así que un
 *    respaldo filtrado no expone el trabajo de ningún niño.
 *  · Se descargan siempre a través de la API (que revisa permisos y descifra),
 *    nunca con un enlace directo al almacén.
 *  · `ALMACEN=s3` habla con MinIO firmando a mano con SigV4 (sin SDK);
 *    `ALMACEN=disco` es para desarrollo y en producción no se permite.
 */

export interface Almacen {
  guardar(llave: string, datos: Buffer): Promise<void>;
  leer(llave: string): Promise<Buffer>;
  borrar(llave: string): Promise<void>;
}

/**
 * Formato v2: `AE2` + huella de la llave (8 bytes) + IV (12) + etiqueta (16) +
 * cuerpo. La huella deja rotar `ARCHIVOS_CLAVE` sin perder lo guardado (se
 * descifra con la anterior, `ARCHIVOS_CLAVE_ANTERIOR`), y la llave del almacén
 * va como dato autenticado (AAD): un archivo copiado a la llave de otro niño
 * dentro del bucket no descifra (auditoría 02-12-2026).
 */
const MAGIA = Buffer.from('AE2');
const CABECERA = 3 + 8 + 12 + 16;

export const huellaDeLlave = (clave: Buffer) =>
  createHash('sha256').update(clave).digest().subarray(0, 8);

export function cifrarArchivo(datos: Buffer, clave: Buffer, llaveAlmacen = ''): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave, iv, { authTagLength: 16 });
  c.setAAD(Buffer.from(llaveAlmacen));
  const cuerpo = Buffer.concat([c.update(datos), c.final()]);
  return Buffer.concat([MAGIA, huellaDeLlave(clave), iv, c.getAuthTag(), cuerpo]);
}

export function descifrarArchivo(
  guardado: Buffer,
  claves: Buffer | Buffer[],
  llaveAlmacen = '',
): Buffer {
  if (guardado.length < CABECERA || !guardado.subarray(0, 3).equals(MAGIA)) {
    throw new Error('Archivo con formato desconocido');
  }
  const huella = guardado.subarray(3, 11);
  const clave = (Array.isArray(claves) ? claves : [claves]).find((k) =>
    huellaDeLlave(k).equals(huella),
  );
  if (!clave) throw new Error('El archivo se cifró con una llave que ya no está configurada');
  const iv = guardado.subarray(11, 23);
  const tag = guardado.subarray(23, 39);
  const d = createDecipheriv('aes-256-gcm', clave, iv, { authTagLength: 16 });
  d.setAAD(Buffer.from(llaveAlmacen));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(guardado.subarray(CABECERA)), d.final()]);
}

export function llaveDeCifrado(secreto: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secreto, 'acceso-escuelas', 'archivos-v1', 32));
}

/** Disco local, solo para desarrollo. La llave no puede escapar del directorio. */
export class AlmacenDisco implements Almacen {
  constructor(private readonly raiz: string) {}

  private ruta(llave: string) {
    const raiz = resolve(this.raiz);
    const r = resolve(raiz, llave);
    if (!r.startsWith(raiz + sep)) throw new Error('Llave fuera del almacén');
    return r;
  }

  async guardar(llave: string, datos: Buffer) {
    const r = this.ruta(llave);
    await mkdir(dirname(r), { recursive: true });
    await writeFile(r, datos);
  }

  leer(llave: string) {
    return readFile(this.ruta(llave));
  }

  async borrar(llave: string) {
    await rm(this.ruta(llave), { force: true });
  }
}

const sha256hex = (d: Buffer | string) => createHash('sha256').update(d).digest('hex');
const hmac = (k: Buffer | string, d: string) => createHmac('sha256', k).update(d).digest();

/** MinIO (o cualquier S3) con firma SigV4 de estilo ruta: `endpoint/bucket/llave`. */
export class AlmacenS3 implements Almacen {
  http: typeof fetch = fetch;

  constructor(
    private readonly cfg: {
      endpoint: string;
      bucket: string;
      region: string;
      accessKey: string;
      secretKey: string;
    },
  ) {}

  /** Cabeceras firmadas con SigV4. Exportado para probarlo contra un vector fijo. */
  firmar(
    metodo: string,
    llave: string,
    cuerpo: Buffer | null,
    ahora = new Date(),
  ): { url: string; cabeceras: Record<string, string> } {
    const url = new URL(
      `${this.cfg.endpoint.replace(/\/+$/, '')}/${this.cfg.bucket}/${llave.split('/').map(encodeURIComponent).join('/')}`,
    );
    const fecha = ahora
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
    const dia = fecha.slice(0, 8);
    const hashCuerpo = sha256hex(cuerpo ?? '');
    const cabeceras: Record<string, string> = {
      host: url.host,
      'x-amz-content-sha256': hashCuerpo,
      'x-amz-date': fecha,
    };
    const nombres = Object.keys(cabeceras).sort();
    const canonica = [
      metodo,
      url.pathname,
      '',
      nombres.map((n) => `${n}:${cabeceras[n]}\n`).join(''),
      nombres.join(';'),
      hashCuerpo,
    ].join('\n');
    const alcance = `${dia}/${this.cfg.region}/s3/aws4_request`;
    const aFirmar = ['AWS4-HMAC-SHA256', fecha, alcance, sha256hex(canonica)].join('\n');
    const kFirma = hmac(
      hmac(hmac(hmac(`AWS4${this.cfg.secretKey}`, dia), this.cfg.region), 's3'),
      'aws4_request',
    );
    const firma = createHmac('sha256', kFirma).update(aFirmar).digest('hex');
    return {
      url: url.toString(),
      cabeceras: {
        ...cabeceras,
        authorization: `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKey}/${alcance}, SignedHeaders=${nombres.join(';')}, Signature=${firma}`,
      },
    };
  }

  private async pedir(metodo: string, llave: string, cuerpo: Buffer | null) {
    const { url, cabeceras } = this.firmar(metodo, llave, cuerpo);
    // fetch pone el Host solo; mandarlo a mano lo rechaza undici.
    const enviar: Record<string, string> = { ...cabeceras };
    delete enviar.host;
    const res = await this.http(url, {
      method: metodo,
      headers: enviar,
      body: cuerpo ? new Uint8Array(cuerpo) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    if (metodo === 'GET' && res.status === 404) {
      await res.arrayBuffer().catch(() => undefined);
      throw new NotFoundException('El archivo ya no está en el almacén.');
    }
    if (!res.ok && !(metodo === 'DELETE' && res.status === 404)) {
      await res.arrayBuffer().catch(() => undefined);
      throw new Error(`Almacén respondió ${res.status} a ${metodo}`);
    }
    return res;
  }

  async guardar(llave: string, datos: Buffer) {
    await this.pedir('PUT', llave, datos);
  }

  async leer(llave: string) {
    const res = await this.pedir('GET', llave, null);
    return Buffer.from(await res.arrayBuffer());
  }

  async borrar(llave: string) {
    await this.pedir('DELETE', llave, null);
  }
}

@Injectable()
export class AlmacenArchivosService {
  private readonly logger = new Logger(AlmacenArchivosService.name);
  private almacen: Almacen | null = null;

  constructor(private readonly config: ConfigService) {}

  private leerCfg(k: string) {
    return (this.config.get<string>(k) ?? '').trim();
  }

  /**
   * Solo desarrollo y pruebas pueden arrancar sin configuración explícita.
   * Antes bastaba con que NODE_ENV no fuera «production» (p. ej. «staging»)
   * para caer al disco y a una llave derivada (auditoría 02-12-2026).
   */
  private produccion() {
    return !['development', 'test', ''].includes(this.leerCfg('NODE_ENV'));
  }

  clave(): Buffer {
    return this.claves()[0];
  }

  /** La llave actual primero; la anterior solo para leer lo guardado antes de rotar. */
  claves(): Buffer[] {
    const secreto = this.leerCfg('ARCHIVOS_CLAVE');
    if (!secreto) {
      if (this.produccion()) {
        throw new ServiceUnavailableException(
          'Falta ARCHIVOS_CLAVE: no se reciben archivos sin cifrado.',
        );
      }
      return [llaveDeCifrado(`dev-${this.leerCfg('JWT_SECRET') || 'local'}`)];
    }
    if (secreto.length < 32) {
      throw new ServiceUnavailableException(
        'ARCHIVOS_CLAVE es demasiado corta (mínimo 32 caracteres).',
      );
    }
    const anterior = this.leerCfg('ARCHIVOS_CLAVE_ANTERIOR');
    return [llaveDeCifrado(secreto), ...(anterior ? [llaveDeCifrado(anterior)] : [])];
  }

  private obtener(): Almacen {
    if (this.almacen) return this.almacen;
    const tipo = this.leerCfg('ALMACEN') || (this.produccion() ? 's3' : 'disco');
    if (tipo === 's3') {
      const cfg = {
        endpoint: this.leerCfg('ALMACEN_S3_ENDPOINT'),
        bucket: this.leerCfg('ALMACEN_S3_BUCKET'),
        region: this.leerCfg('ALMACEN_S3_REGION') || 'us-east-1',
        accessKey: this.leerCfg('ALMACEN_S3_ACCESS_KEY'),
        secretKey: this.leerCfg('ALMACEN_S3_SECRET_KEY'),
      };
      if (!cfg.endpoint || !cfg.bucket || !cfg.accessKey || !cfg.secretKey) {
        throw new ServiceUnavailableException('El almacén de archivos no está configurado.');
      }
      this.almacen = new AlmacenS3(cfg);
    } else if (tipo === 'disco') {
      if (this.produccion()) {
        throw new ServiceUnavailableException(
          'En producción los archivos van a MinIO, no al disco.',
        );
      }
      this.almacen = new AlmacenDisco(
        this.leerCfg('ALMACEN_DIR') || join(process.cwd(), '.almacen'),
      );
    } else {
      throw new ServiceUnavailableException(`ALMACEN="${tipo}" no existe. Valores: s3, disco.`);
    }
    this.logger.log(`Almacén de archivos: ${tipo}`);
    return this.almacen;
  }

  async guardarCifrado(llave: string, datos: Buffer) {
    await this.obtener().guardar(llave, cifrarArchivo(datos, this.clave(), llave));
  }

  async leerDescifrado(llave: string) {
    return descifrarArchivo(await this.obtener().leer(llave), this.claves(), llave);
  }

  async borrar(llave: string) {
    await this.obtener().borrar(llave);
  }
}
