import { All, Controller, Module, Req, Res, type RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { NoAuditar } from '../auditoria/decoradores/auditar.decorator';
import { Publico } from '../auth/decoradores/publico.decorator';
import { ConsolaService } from '../consola/consola.service';
import { ControlService } from './control.service';

/**
 * `/api/control/v1/*`: la consola central de Zynora administra las escuelas.
 * Pública para el JWT (no hay sesión de persona): la autenticación es la firma
 * Ed25519 de la consola, que verifica el adaptador sobre el cuerpo CRUDO.
 * La bitácora la escribe ConsolaService a nombre de CONTROL_ACTOR_ID.
 */
@Publico()
@NoAuditar()
@ApiExcludeController()
@Throttle({ default: { limit: 240, ttl: 60_000 } })
@Controller('control/v1')
export class ControlController {
  constructor(private readonly control: ControlService) {}

  @All('*')
  async atender(@Req() req: RawBodyRequest<Request>, @Res() res: Response) {
    // La firma cubre la ruta desde `/control/v1`; el prefijo global `/api` no entra.
    const ruta = req.originalUrl.replace(/^\/api(?=\/control\/v1\/)/, '');
    const cuerpo = req.rawBody ? req.rawBody.toString('utf8') : '';
    const r = await this.control.atender({ metodo: req.method, ruta, cabeceras: req.headers, cuerpo });
    res.status(r.estado).setHeader('cache-control', 'no-store').json(r.cuerpo);
  }
}

// ConsolaService se provee aquí (sus dependencias son globales) para no tocar ConsolaModule.
@Module({
  controllers: [ControlController],
  providers: [ControlService, ConsolaService],
})
export class ControlModule {}
