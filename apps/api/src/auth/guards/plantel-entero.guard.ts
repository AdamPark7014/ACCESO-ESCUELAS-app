import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { alcanceDeLaDireccion, negarFueraDeAlcance } from '../../escuela/alcance-direccion';
import type { UsuarioActual } from '../tipos';

/**
 * Rutas que mueven o leen datos de TODO el plantel y todavía no se recortan por nivel o carrera (cobranza,
 * colegiaturas, pagos y el digest semanal): una dirección con nivel o carrera no entra (decisión a, 05-12-2026).
 *
 * Va DESPUÉS de `RolesGuard` (los guards de clase corren tras los globales), así que `req.usuario.rolReal` ya
 * distingue a rectoría, administración y los papeles que entran «como» dirección (caja…): para ellos y para
 * cualquiera que no sea una dirección de cuenta, el alcance es TODO y pasa. Sin asignación, el 403 dice a quién
 * pedirla.
 */
@Injectable()
export class PlantelEnteroGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const usuario: UsuarioActual | undefined = req.usuario;
    if (!usuario) return true; // ruta pública: no hay dirección que recortar
    const tenantId = usuario.tenantId ?? req.params?.tenantId;
    if (!tenantId) return true;
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, usuario);
    if (alcance.tipo === 'TODO') return true;
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    throw new ForbiddenException(
      'Esto es de todo el plantel (cobranza, colegiaturas, pagos, avisos masivos) y todavía no se recorta por nivel: ' +
        'lo atienden administración, rectoría y caja. Tu dirección ve solo su nivel o carrera.',
    );
  }
}
