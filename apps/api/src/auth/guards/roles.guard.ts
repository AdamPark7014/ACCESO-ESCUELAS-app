import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RolUsuario } from '../roles';
import { CLAVE_ROLES } from '../decoradores/roles.decorator';
import type { UsuarioActual } from '../tipos';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const permitidos = this.reflector.getAllAndOverride<RolUsuario[]>(CLAVE_ROLES, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!permitidos || permitidos.length === 0) return true;

    const usuario: UsuarioActual | undefined = ctx.switchToHttp().getRequest().usuario;
    if (!usuario) return true; // ruta pública: no hay rol que revisar

    if (usuario.rol === 'SUPER_ADMIN') return true;

    if (!permitidos.includes(usuario.rol)) {
      throw new ForbiddenException(
        `Tu rol (${usuario.rol}) no puede hacer esto. Se requiere: ${permitidos.join(', ')}`,
      );
    }
    return true;
  }
}
