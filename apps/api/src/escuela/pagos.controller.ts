import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PagosService, type ProveedorCheckout } from './pagos.service';

// F3-PAGOS — checkout / condonar / listado (TUTOR puede pagar, no condonar)
@ApiTags('pagos')
@Controller('tenants/:tenantId/cobranza')
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'OPERADOR', 'DOCENTE', 'TUTOR')
  @Get('cargos')
  listar(@Param('tenantId') tenantId: string, @Usuario() actor: UsuarioActual) {
    return this.pagos.listarCargos(tenantId, actor);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'OPERADOR', 'TUTOR')
  @Post('cargos/:cargoId/checkout')
  checkout(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Body() body: { proveedor?: ProveedorCheckout },
    @Usuario() actor: UsuarioActual,
  ) {
    const proveedor = body?.proveedor ?? 'DEMO';
    return this.pagos.checkout(tenantId, cargoId, proveedor, actor);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cargos/:cargoId/condonar')
  condonar(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Body() body: { motivo: string },
    @Usuario() actor: UsuarioActual,
  ) {
    return this.pagos.condonar(tenantId, cargoId, body?.motivo ?? '', actor);
  }
}
