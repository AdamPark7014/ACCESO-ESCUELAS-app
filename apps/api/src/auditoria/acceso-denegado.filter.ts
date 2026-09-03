import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BitacoraService } from './bitacora.service';

/**
 * Registra los rechazos de los guards.
 *
 * Los guards corren ANTES que los interceptores, así que un 403 del
 * TenantGuard nunca llegaba a la bitácora — y "alguien intentó abrir una
 * puerta de otro cliente" es justo lo que sí quieres ver ahí.
 */
@Catch(ForbiddenException, UnauthorizedException)
export class AccesoDenegadoFilter implements ExceptionFilter {
  constructor(private readonly bitacora: BitacoraService) {}

  catch(error: ForbiddenException | UnauthorizedException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { usuario?: any; params?: any }>();
    const res = ctx.getResponse<Response>();
    const codigo = error.getStatus();
    const ruta = req.originalUrl ?? req.url;

    // El login ya se audita en AuthService con su tenant y su motivo; si no
    // lo saltamos, cada intento fallido deja dos renglones.
    if (ruta.includes('/auth/login')) {
      const cuerpoLogin = error.getResponse();
      res.status(codigo).json(typeof cuerpoLogin === 'string' ? { message: cuerpoLogin } : cuerpoLogin);
      return;
    }

    void this.bitacora.registrar({
      usuario: req.usuario,
      // El del actor, no el que intentó tocar: ese va al detalle.
      tenantId: req.usuario?.tenantId ?? null,
      accion: codigo === 403 ? 'seguridad.acceso-denegado' : 'seguridad.no-autenticado',
      metodo: req.method,
      ruta,
      exito: false,
      codigo,
      duracionMs: 0,
      detalle: {
        motivo: error.message,
        tenantSolicitado: req.params?.tenantId ?? null,
        params: req.params,
        // Sin body: un 401 puede venir de un login y ahí va la contraseña.
      },
      ip: ((req.headers?.['x-forwarded-for'] as string)?.split(',')[0] ?? req.ip)?.trim(),
      userAgent: req.headers?.['user-agent'] as string,
    });

    const cuerpo = error.getResponse();
    res.status(codigo).json(typeof cuerpo === 'string' ? { message: cuerpo } : cuerpo);
  }
}
