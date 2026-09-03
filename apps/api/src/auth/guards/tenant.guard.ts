import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { UsuarioActual } from '../tipos';

/**
 * Aislamiento entre clientes.
 *
 * HCT no es multi-tenant: el aislamiento lo ponemos nosotros. Sin esto, un
 * token válido de un cliente podría abrir las puertas de otro con solo cambiar
 * el :tenantId de la URL. Es el guard que de verdad importa.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const usuario: UsuarioActual | undefined = req.usuario;
    const tenantEnRuta: string | undefined = req.params?.tenantId;

    if (!usuario || !tenantEnRuta) return true;
    if (usuario.rol === 'SUPER_ADMIN') return true;

    if (usuario.tenantId !== tenantEnRuta) {
      // Mismo mensaje siempre: no confirmamos si ese tenant existe.
      throw new ForbiddenException('No tienes acceso a ese tenant');
    }
    return true;
  }
}
