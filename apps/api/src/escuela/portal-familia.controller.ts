import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import type { Proposito } from './dominio/consentimiento';
import { PortalFamiliaService } from './portal-familia.service';
import { AcumuladoService } from './acumulado.service';
import { LoQueSigueService } from './lo-que-sigue.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/**
 * Portal del tutor. Vive fuera de EscuelaController porque el @Roles de clase
 * de ese controlador excluye TUTOR (panel operativo de puertas / enrolamiento).
 */
@ApiTags('familia')
@Roles('TUTOR', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Ambito('familia')
@Controller('tenants/:tenantId/familia')
export class PortalFamiliaController {
  constructor(
    private readonly portal: PortalFamiliaService,
    private readonly acumulado: AcumuladoService,
    private readonly loQueSigue: LoQueSigueService,
  ) {}

  /** «Lo que sigue» de un hijo: vencida, hoy, pronto y calificaciones recientes. */
  @Roles('TUTOR')
  @Get('hijos/:alumnoId/lo-que-sigue')
  @ApiOperation({ summary: 'Pendientes y calificaciones recientes de un hijo' })
  async loQueSigueDeHijo(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() usuario: UsuarioActual,
  ) {
    const tutorId = this.portal.resolverTutorId(usuario);
    const relacion = await this.portal.exigirAlumnoDelTutor(tenantId, tutorId, alumnoId);
    if (relacion.alumno.nivel === 'UNIVERSIDAD') {
      throw new ForbiddenException('En universidad el alumno decide quién ve sus datos.');
    }
    return this.loQueSigue.deAlumno(tenantId, alumnoId);
  }

  /**
   * Cuántas faltas lleva cada hijo en el periodo, y cuántas lleva su grupo.
   *
   * El portal contestaba «¿llegó hoy?» y nada más. Lo que cambia el
   * comportamiento del alumno es el acumulado, y decirlo comparado con el
   * grupo funciona mejor que decirlo solo — las cifras y las fuentes están en
   * `dominio/acumulado.ts`.
   *
   * **Solo el tutor de la sesión.** A diferencia de `hijos`, aquí NO se admite
   * `?tutorId=` para que el staff mire el de otro: esta ruta cruza a los
   * compañeros de grupo para calcular la referencia, y una puerta de staff
   * sobre ese cruce es una forma cómoda de sacar el acumulado del plantel
   * entero. Dirección tiene su propia pantalla de inasistencia.
   */
  @Roles('TUTOR')
  @Get('acumulado')
  @ApiOperation({ summary: 'Faltas del periodo por hijo, con la referencia de su grupo' })
  acumuladoDelPeriodo(@Param('tenantId') tenantId: string, @Usuario() usuario: UsuarioActual) {
    return this.acumulado.delTutor(tenantId, usuario.tutorId);
  }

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
