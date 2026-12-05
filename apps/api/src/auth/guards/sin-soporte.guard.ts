import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { UsuarioActual } from '../tipos';

/**
 * Cierra una ruta al soporte de la plataforma (`SUPER_ADMIN`), también en una sesión de soporte abierta desde la
 * consola central.
 *
 * `RolesGuard` deja pasar a SUPER_ADMIN por cualquier `@Roles(...)`. Para los comunicados y los mensajes directos
 * eso sería un hueco de privacidad: lo que una maestra le escribe a una familia no lo lee quien opera la
 * plataforma (decisión de Adam, 05-12-2026: «nadie más lee mensajes ajenos»). Es el mismo juego de
 * `SoloAdministracionGuard`, pero sin dejar pasar a nadie más que lo que ya filtró `@Roles`: a los demás papeles
 * no los toca.
 *
 * Va junto con las cinco capacidades de comunicación en `CAPACIDADES_SIN_COMODIN_SUPER_ADMIN` (packages/dominio):
 * la web no ofrece la pantalla y la API niega aunque alguien llame a mano.
 */
@Injectable()
export class SinSoporteGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const usuario: UsuarioActual | undefined = ctx.switchToHttp().getRequest().usuario;
    if (!usuario) return true; // ruta pública: no hay rol que revisar
    if ((usuario.rolReal ?? usuario.rol) === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Los comunicados y los mensajes son de la comunidad escolar: el soporte de la plataforma no los manda ni los lee.',
      );
    }
    return true;
  }
}
