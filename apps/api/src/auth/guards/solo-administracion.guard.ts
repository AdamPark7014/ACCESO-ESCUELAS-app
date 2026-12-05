import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { UsuarioActual } from '../tipos';

/**
 * Cierra una ruta al soporte de la plataforma (`SUPER_ADMIN`), también cuando trabaja en una sesión de soporte
 * abierta desde la consola central (esa sesión es el mismo SUPER_ADMIN, anclado al plantel).
 *
 * `RolesGuard` deja pasar a SUPER_ADMIN por cualquier `@Roles(...)`, así que `@Roles('ADMIN')` solo no basta
 * para negarle una ruta. Esta es la excepción explícita y va por ruta, junto con la capacidad que la ampara en
 * `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN` (packages/dominio): la web no enseña el botón y la API lo niega aunque
 * alguien llame a mano.
 *
 * Hoy la usa `POST colegiaturas/pagos/:id/anular` (Adam, 05-12-2026: «solo administración anula»): el dinero del
 * colegio lo responde su propia administración y, si soporte necesita anular algo, que se lo pida ella.
 *
 * Va DESPUÉS de `RolesGuard` (los guards de clase y de ruta corren tras los globales): a los demás papeles ya
 * los filtró `@Roles`; aquí solo se niega al operador de la plataforma.
 */
@Injectable()
export class SoloAdministracionGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const usuario: UsuarioActual | undefined = ctx.switchToHttp().getRequest().usuario;
    if (!usuario) return true; // ruta pública: no hay rol que revisar
    if ((usuario.rolReal ?? usuario.rol) === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Esta acción es solo de la administración del colegio, no del soporte de la plataforma. Pídele a la administración que la haga.',
      );
    }
    return true;
  }
}
