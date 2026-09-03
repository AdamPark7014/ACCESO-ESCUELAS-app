import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth.service';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorator';

/**
 * Guard global: por defecto TODO exige token. Para abrir una ruta hay que
 * marcarla con @Publico() explícitamente.
 *
 * Al revés (guard opt-in) un olvido deja un endpoint abierto — y en esta API
 * un endpoint abierto abre puertas de verdad.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (esPublico) return true;

    const req = ctx.switchToHttp().getRequest();
    const cabecera: string | undefined = req.headers?.authorization;

    if (!cabecera?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Falta el encabezado Authorization: Bearer <token>');
    }

    req.usuario = await this.auth.validarToken(cabecera.slice(7).trim());
    return true;
  }
}
