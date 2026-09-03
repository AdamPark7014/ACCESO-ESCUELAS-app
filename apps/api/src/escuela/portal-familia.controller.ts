import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import type { Proposito } from './dominio/consentimiento';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * Portal del tutor. Vive fuera de EscuelaController porque el @Roles de clase
 * de ese controlador excluye TUTOR (panel operativo de puertas / enrolamiento).
 */
@ApiTags('familia')
@Roles('TUTOR', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId/familia')
export class PortalFamiliaController {
  constructor(private readonly portal: PortalFamiliaService) {}

  @Get('hijos')
  @ApiOperation({ summary: 'Alumnos vinculados al tutor (o ?tutorId= para staff)' })
  hijos(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Query('tutorId') tutorId?: string,
  ) {
    return this.portal.hijos(tenantId, usuario, tutorId);
  }

  @Get('consentimientos')
  @ApiOperation({ summary: 'Consentimientos de los hijos del tutor' })
  consentimientos(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
    @Query('tutorId') tutorId?: string,
  ) {
    return this.portal.listarConsentimientos(tenantId, usuario, {
      alumnoId,
      tutorIdQuery: tutorId,
    });
  }

  @Post('consentimientos')
  @ApiOperation({ summary: 'Otorgar consentimiento desde el portal (sin photoData)' })
  otorgar(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Body()
    body: {
      alumnoId: string;
      proposito: Proposito;
      medio?: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
      tutorId?: string;
    },
  ) {
    return this.portal.otorgarConsentimiento(tenantId, usuario, body);
  }

  @Post('consentimientos/:id/revocar')
  @ApiOperation({ summary: 'Revocar un consentimiento OTORGADO del tutor (sin photoData)' })
  revocar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
  ) {
    return this.portal.revocarConsentimiento(tenantId, usuario, id);
  }

  @Get('notificaciones')
  @ApiOperation({ summary: 'Avisos in-app del tutor' })
  notificaciones(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Query('tutorId') tutorId?: string,
  ) {
    return this.portal.notificaciones(tenantId, usuario, tutorId);
  }

  @Patch('notificaciones/:id/leer')
  @ApiOperation({ summary: 'Marcar un aviso como leído' })
  marcarLeida(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() usuario: UsuarioActual,
    @Query('tutorId') tutorId?: string,
  ) {
    return this.portal.marcarLeida(tenantId, usuario, id, tutorId);
  }
}
