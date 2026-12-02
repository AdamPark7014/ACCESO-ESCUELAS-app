import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { rolEfectivo, type Ambito } from '@escuela/dominio';
import type { RolUsuario } from '../roles';
import { CLAVE_AMBITO } from '../decoradores/ambito.decorator';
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

    const req = ctx.switchToHttp().getRequest();
    const usuario: UsuarioActual | undefined = req.usuario;
    if (!usuario) return true; // ruta pública: no hay rol que revisar

    if (usuario.rol === 'SUPER_ADMIN') return true;
    if (permitidos.includes(usuario.rol)) return true;

    // Papeles que actúan como otro rol dentro de su ámbito (prefectura,
    // orientación, control escolar, caja, rectoría, dirección académica).
    const ambitos = this.reflector.getAllAndOverride<Ambito[]>(CLAVE_AMBITO, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const como = rolEfectivo(usuario.rol, permitidos, ambitos);
    if (como) {
      // El servicio ve el rol con el que entró; el real queda para la bitácora.
      req.usuario = { ...usuario, rol: como, rolReal: usuario.rol };
      return true;
    }
    throw new ForbiddenException(
      `Tu rol (${usuario.rol}) no puede hacer esto. Se requiere: ${permitidos.join(', ')}`,
    );
  }
}
