import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrivacidadService } from './privacidad.service';
import { AMBITOS } from '@escuela/dominio';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/**
 * Derechos ARCO. Recibir (TUTOR / ventanilla) ≠ conceder/ejecutar (ADMIN/DIRECTOR).
 * No afirma cumplimiento LFPDPPP.
 */
@ApiTags('privacidad')
@Ambito('gobierno')
@Controller('tenants/:tenantId/privacidad')
export class PrivacidadController {
  constructor(private readonly privacidad: PrivacidadService) {}

  /**
   * OJO con los dos «avisos», que no son lo mismo y el nombre engaña:
   *
   *   `GET aviso`          → nuestro descargo interno. «Esta plataforma no
   *                          afirma cumplimiento de la LFPDPPP.» Es para el
   *                          colegio, no para la familia.
   *   `GET aviso-vigente`  → el AVISO DE PRIVACIDAD del plantel, el documento
   *                          que el papá lee antes de autorizar el rostro de
   *                          su hijo. Es el que exige el art. 15.
   *
   * La ruta corta se quedó con el descargo por historia. No se renombra
   * porque la web ya la consume y la rotula bien («descargo»); lo que faltaba
   * era la otra, que no existía.
   */
  @Ambito(...AMBITOS)
  @Get('aviso')
  @Roles('ADMIN', 'DIRECTOR', 'TUTOR', 'SUPER_ADMIN', 'DOCENTE', 'OPERADOR')
  @ApiOperation({ summary: 'Descargo de la plataforma: NO es el aviso de privacidad' })
  aviso() {
    return this.privacidad.avisosLegales();
  }

  @Ambito(...AMBITOS)
  @Get('aviso-vigente')
  @Roles('ADMIN', 'DIRECTOR', 'TUTOR', 'SUPER_ADMIN', 'DOCENTE', 'OPERADOR', 'RECEPCION')
  @ApiOperation({
    summary: 'El aviso de privacidad del plantel, con su cuerpo, versión y hash',
  })
  avisoVigente(@Param('tenantId') tenantId: string) {
    return this.privacidad.avisoVigente(tenantId);
  }

  @Get('aviso/impacto')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({
    summary: 'A cuántas familias obligaría a re-autorizar publicar una versión nueva',
  })
  impactoAviso(@Param('tenantId') tenantId: string) {
    return this.privacidad.impactoDeReconsentimiento(tenantId);
  }

  @Post('aviso')
  @Auditar('privacidad.publicar-aviso')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @ApiOperation({
    summary:
      'Publicar versión nueva del aviso. Deja sin efecto las autorizaciones: exige confirmación',
  })
  publicarAviso(
    @Param('tenantId') tenantId: string,
    @Usuario() usuario: UsuarioActual,
    @Body() body: { version: string; cuerpo: string; confirmoReconsentimiento?: boolean },
  ) {
    return this.privacidad.publicarAviso(tenantId, usuario, body);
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
    @Body()
    body: {
      alumnoId: string;
      tipo: 'ACCESO' | 'RECTIFICACION' | 'CANCELACION' | 'OPOSICION';
      tutorId?: string;
    },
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
  @ApiOperation({
    summary: 'Prórroga única por un periodo igual (avisada dentro del plazo original)',
  })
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
