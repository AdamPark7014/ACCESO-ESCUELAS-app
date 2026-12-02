import { Controller, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { AccesoService } from './acceso.service';
import { Roles } from './decoradores/roles.decorator';
import { Usuario } from './decoradores/usuario.decorator';
import type { UsuarioActual } from './tipos';
import { Ambito } from './decoradores/ambito.decorator';

/** CUENTAS-F1 — dirección manda a alguien de su plantel el enlace para elegir contraseña. */
@ApiTags('auth')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Ambito('gobierno')
@Controller('tenants/:tenantId/usuarios/:usuarioId/invitacion')
export class InvitacionesController {
  constructor(private readonly acceso: AccesoService) {}

  @Auditar('auth.invitar')
  @Post()
  @ApiOperation({ summary: 'Manda un enlace de invitación (72 h) para fijar contraseña' })
  invitar(
    @Param('tenantId') tenantId: string,
    @Param('usuarioId') usuarioId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.acceso.invitar(quien, tenantId, usuarioId);
  }
}
