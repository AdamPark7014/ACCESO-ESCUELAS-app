import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { alcanceDeLaDireccion, negarFueraDeAlcance } from '../../escuela/alcance-direccion';
import { MENSAJE_DINERO_SOLO_DE_ADMINISTRACION } from '@escuela/dominio';
import { CLAVE_LECTURA_RECORTADA } from '../decoradores/lectura-recortada.decorator';
import type { UsuarioActual } from '../tipos';

/**
 * Rutas de dinero que una dirección con nivel o carrera NO usa (decisión a, 05-12-2026): cobrar, condonar, emitir
 * cargos, conciliar, comprobantes, todo colegiaturas y el digest semanal. Solo entra por las rutas marcadas
 * `@LecturaRecortada()` (la lista de cargos y el resumen de cobranza), cuyos servicios recortan lo que leen a su
 * nivel o carrera: «en Cobranza ve solo los adeudos y la morosidad de su recorte, en lectura» (Adam, 05-12-2026).
 * Todo lo demás se cierra por omisión: una ruta de dinero nueva nace negada a esa dirección.
 *
 * Va DESPUÉS de `RolesGuard` (los guards de clase corren tras los globales), así que `req.usuario.rolReal` ya
 * distingue a rectoría, administración y los papeles que entran «como» dirección (caja…): para ellos y para
 * cualquiera que no sea una dirección de cuenta, el alcance es TODO y pasa. Sin asignación, el 403 dice a quién
 * pedirla.
 */
@Injectable()
export class PlantelEnteroGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const usuario: UsuarioActual | undefined = req.usuario;
    if (!usuario) return true; // ruta pública: no hay dirección que recortar
    const tenantId = usuario.tenantId ?? req.params?.tenantId;
    if (!tenantId) return true;
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, usuario);
    if (alcance.tipo === 'TODO') return true;
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const recortaElServicio = this.reflector.getAllAndOverride<boolean | undefined>(CLAVE_LECTURA_RECORTADA, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (recortaElServicio) return true;
    throw new ForbiddenException(MENSAJE_DINERO_SOLO_DE_ADMINISTRACION);
  }
}
