import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { HctError, HctSinCredenciales } from '@hik/client';
import type { Response } from 'express';

/**
 * Traduce los fallos de Hikvision a códigos que digan la verdad:
 *  - 503 si el que está mal configurado eres tú (faltan AK/SK)
 *  - 502 si el que falló fue el proveedor
 * Un 500 genérico esconde la única información útil que tiene el error.
 */
@Catch(HctError, HctSinCredenciales)
export class HctExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Hikvision');

  catch(error: HctError | HctSinCredenciales, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (error instanceof HctSinCredenciales) {
      this.logger.warn(error.message);
      return res.status(503).json({ error: error.message, causa: 'sin-credenciales' });
    }

    this.logger.error(`${error.errorCode} · ${error.subsistema} · ${error.path}`);
    res.status(502).json({
      error: error.message,
      errorCode: error.errorCode,
      subsistema: error.subsistema,
    });
  }
}
