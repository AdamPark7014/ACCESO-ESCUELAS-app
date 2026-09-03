import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrivacidadService } from './privacidad.service';

/**
 * Derechos ARCO. Recibir (TUTOR / ventanilla) ≠ conceder/ejecutar (ADMIN/DIRECTOR).
 * No afirma cumplimiento LFPDPPP.
 */
@ApiTags('privacidad')
@Controller('tenants/:tenantId/privacidad')
export class PrivacidadController {
  constructor(private readonly privacidad: PrivacidadService) {}

  @Get('aviso')
  @Roles('ADMIN', 'DIRECTOR', 'TUTOR', 'SUPER_ADMIN', 'DOCENTE', 'OPERADOR')
  @ApiOperation({ summary: 'Aviso: no afirma cumplimiento LFPDPPP' })
  aviso() {
    return this.privacidad.avisosLegales();
  }

  @Get('arco')
  @Roles('ADMIN', 'DIRECTOR', 'TUTOR', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Listar solicitudes ARCO del tenant (tutor: solo las suyas)' })
  listar(@Param('tenantId') tenantId: string, @Usuario() usuario: UsuarioActual) {
    return this.privacidad.listar(tenantId, usuario);
  }

  @Post('arco')
  @Roles('ADMIN', 'DIRECTOR', 'TUTOR', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Presentar solicitud ARCO (recibir ≠ conceder)' })
  presentar(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Body() body: { alumnoId: string; tipo: 'ACCESO' | 'RECTIFICACION' | 'CANCELACION' | 'OPOSICION'; tutorId?: string },
  ) {
    return this.privacidad.presentar(tenantId, usuario, body);
  }

  @Patch('arco/:id/tramite')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Marcar EN_TRAMITE (solo staff que resuelve)' })
  tramite(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
  ) {
    return this.privacidad.marcarEnTramite(tenantId, usuario, id);
  }

  @Post('arco/:id/prorroga')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Prórroga única por un periodo igual (avisada dentro del plazo original)' })
  prorroga(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
  ) {
    return this.privacidad.prorrogar(tenantId, usuario, id);
  }

  @Post('arco/:id/resolver')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Conceder o negar (acto distinto de recibir)' })
  resolver(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
    @Body() body: { concedida: boolean; motivo?: string },
  ) {
    return this.privacidad.resolver(tenantId, usuario, id, body);
  }

  @Post('arco/:id/ejecutar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({
    summary:
      'Ejecutar: CANCELACION borra Alumno+Persona+consentimientos, intenta HCT, conserva bitácora/constancia',
  })
  ejecutar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
  ) {
    return this.privacidad.ejecutar(tenantId, usuario, id);
  }
}
