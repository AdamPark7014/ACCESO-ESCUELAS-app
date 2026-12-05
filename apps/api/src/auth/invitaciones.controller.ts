import { Body, Controller, Param, Post } from '@nestjs/common';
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
@Controller('tenants/:tenantId/usuarios')
export class InvitacionesController {
  constructor(private readonly acceso: AccesoService) {}

  // Va antes que `:usuarioId/invitacion` para que «invitaciones» nunca se lea como un id.
  @Auditar('auth.invitar-lote')
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('invitaciones')
  @ApiOperation({
    summary:
      'Reenvía la invitación a todas las cuentas activas que nunca han entrado (personal o familias). Exige confirmar: true.',
  })
  invitarVarios(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { ambito?: string; usuarioIds?: string[]; confirmar?: boolean },
  ) {
    return this.acceso.invitarVarios(quien, tenantId, body ?? {});
  }

  @Auditar('auth.invitar')
  @Post(':usuarioId/invitacion')
  @ApiOperation({ summary: 'Manda (o reenvía) un enlace de invitación (72 h) para fijar contraseña' })
  invitar(
    @Param('tenantId') tenantId: string,
    @Param('usuarioId') usuarioId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.acceso.invitar(quien, tenantId, usuarioId);
  }
}
