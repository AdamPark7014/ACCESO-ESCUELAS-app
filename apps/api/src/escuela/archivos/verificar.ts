import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { MAX_ARCHIVOS_POR_INTENTO, MAX_BYTES_ARCHIVO, tipoAceptado } from '../dominio/intento';
import { sanearCuerpoNotificacion } from '../mensajeria/sanear-cuerpo';
import { AntivirusService } from './antivirus';

/** Lo mínimo de un archivo recibido por multer (memoria). */
export interface ArchivoSubido {
  originalname: string;
  size: number;
  buffer: Buffer;
}

/**
 * busboy (multer 2) decodifica el nombre del archivo como latin1: «Ñandú.pdf»
 * llega con mojibake. Si al reinterpretarlo sale UTF-8 válido, ese es el nombre.
 */
export function nombreEnUtf8(nombre: string): string {
  const reinterpretado = Buffer.from(nombre, 'latin1').toString('utf8');
  return reinterpretado.includes('�') ? nombre : reinterpretado;
}

/** Revisa tamaño, tipo y virus de los archivos que sube una familia (justificantes). */
@Injectable()
export class VerificadorArchivosService {
  constructor(private readonly antivirus: AntivirusService) {}

  async verificarArchivos(archivos: ArchivoSubido[]) {
    if (archivos.length > MAX_ARCHIVOS_POR_INTENTO) {
      throw new BadRequestException(`Máximo ${MAX_ARCHIVOS_POR_INTENTO} archivos por vez.`);
    }
    const listos: Array<{ nombre: string; tipo: string; datos: Buffer; revision: 'LIMPIO' | 'SIN_REVISAR' }> = [];
    for (const a of archivos) {
      if (a.size > MAX_BYTES_ARCHIVO || a.buffer.length > MAX_BYTES_ARCHIVO) {
        throw new BadRequestException(`«${a.originalname}» pasa de 25 MB.`);
      }
      const tipo = tipoAceptado(a.buffer, a.originalname);
      if (!tipo) {
        throw new UnprocessableEntityException(
          `«${a.originalname}» no es un tipo aceptado (PDF, imagen, Word, Excel, PowerPoint, audio o video).`,
        );
      }
      const r = await this.antivirus.revisar(a.buffer);
      if (r.estado === 'INFECTADO') {
        throw new UnprocessableEntityException(`«${a.originalname}» trae un virus y no se recibió.`);
      }
      const nombre = sanearCuerpoNotificacion(nombreEnUtf8(a.originalname))
        .replace(/[\\/\0]/g, '_')
        .slice(0, 180);
      listos.push({ nombre, tipo, datos: a.buffer, revision: r.estado });
    }
    return listos;
  }
}
