import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Socket } from 'node:net';

export type ResultadoAntivirus =
  { estado: 'LIMPIO' } | { estado: 'INFECTADO'; firma: string } | { estado: 'SIN_REVISAR' };

/**
 * Revisión con ClamAV (`clamd`, protocolo INSTREAM por TCP), sin dependencias.
 *
 * Sin `CLAMAV_HOST`: en desarrollo el archivo entra marcado SIN_REVISAR; en
 * producción no se recibe nada (falla cerrado). Con clamd caído también se
 * falla cerrado: preferimos un «inténtalo en un momento» a guardar un archivo
 * de un menor sin revisar.
 */
@Injectable()
export class AntivirusService {
  constructor(private readonly config: ConfigService) {}

  async revisar(datos: Buffer): Promise<ResultadoAntivirus> {
    const host = (this.config.get<string>('CLAMAV_HOST') ?? '').trim();
    if (!host) {
      if (!['development', 'test', ''].includes(this.config.get<string>('NODE_ENV') ?? '')) {
        throw new ServiceUnavailableException(
          'El antivirus no está configurado: no se reciben archivos.',
        );
      }
      return { estado: 'SIN_REVISAR' };
    }
    const puerto = Number(this.config.get<string>('CLAMAV_PORT') ?? 3310);
    try {
      const respuesta = await instream(host, puerto, datos);
      if (/OK\s*$/.test(respuesta)) return { estado: 'LIMPIO' };
      const m = /:\s*(.+)\s+FOUND/.exec(respuesta);
      if (m) return { estado: 'INFECTADO', firma: m[1] };
      throw new Error(respuesta);
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo revisar el archivo con el antivirus. Inténtalo en un momento.',
      );
    }
  }
}

function instream(host: string, puerto: number, datos: Buffer, tiempoMs = 15_000): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const s = new Socket();
    let salida = '';
    s.setTimeout(tiempoMs, () => {
      s.destroy();
      rechazar(new Error('clamd no respondió'));
    });
    // Tope total además del de inactividad: un escaneo eterno no retiene la petición.
    const total = setTimeout(() => {
      s.destroy();
      rechazar(new Error('clamd tardó demasiado'));
    }, 60_000);
    s.on('close', () => clearTimeout(total));
    s.on('error', rechazar);
    s.on('data', (d) => (salida += d.toString()));
    s.on('end', () => resolver(salida.replace(/\0/g, '').trim()));
    s.connect(puerto, host, () => {
      s.write('zINSTREAM\0');
      for (let i = 0; i < datos.length; i += 64 * 1024) {
        const trozo = datos.subarray(i, i + 64 * 1024);
        const largo = Buffer.alloc(4);
        largo.writeUInt32BE(trozo.length);
        s.write(largo);
        s.write(trozo);
      }
      s.write(Buffer.alloc(4));
    });
  });
}
