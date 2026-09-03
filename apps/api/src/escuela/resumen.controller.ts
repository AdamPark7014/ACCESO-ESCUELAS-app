import { Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { NotificacionesService } from './notificaciones.service';
import { ResumenService } from './resumen.service';

@ApiTags('escuela')
@Roles(
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'OPERADOR',
  'RECEPCION',
  'TUTOR',
  'SUPER_ADMIN',
)
@Controller('tenants/:tenantId')
export class ResumenController {
  constructor(
    private readonly resumen: ResumenService,
    private readonly avisos: NotificacionesService,
  ) {}

  @Get('resumen')
  @ApiOperation({
    summary: 'Conteos del plantel; TUTOR solo ve a su familia',
  })
  obtener(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.resumen.obtener(tenantId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('onboarding/recordatorios')
  @ApiOperation({
    summary: 'Siembra avisos de recordatorio a tutores (sin claves HCT)',
  })
  sembrarRecordatorios(@Param('tenantId') tenantId: string) {
    return this.avisos.sembrarRecordatoriosOnboarding(tenantId);
  }
}
