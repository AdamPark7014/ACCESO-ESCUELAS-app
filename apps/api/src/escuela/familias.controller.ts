import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { FamiliasService } from './familias.service';

/**
 * ABM de familias para staff. El portal del tutor vive en PortalFamiliaController
 * (`/familia/*`) y no se toca aquí.
 *
 * Alta de alumno: POST /tenants/:tenantId/alumnos con familiaId (EscuelaController).
 */
@ApiTags('familias')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
@Controller('tenants/:tenantId')
export class FamiliasController {
  constructor(private readonly familias: FamiliasService) {}

  @Get('familias')
  @ApiOperation({ summary: 'Lista familias del plantel con tutores y alumnos' })
  listar(@Param('tenantId') tenantId: string) {
    return this.familias.listar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Post('familias')
  @ApiOperation({ summary: 'Crea una familia en el tenant del token' })
  crear(@Param('tenantId') tenantId: string, @Body() body: { nombre: string }) {
    return this.familias.crear(tenantId, body.nombre);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/tutores')
  @ApiOperation({
    summary:
      'Crea Tutor + Usuario rol TUTOR (contraseña temporal) ligado a la familia. No cruza de tenant.',
  })
  crearTutor(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Body() body: { nombre: string; email: string; telefono?: string; password: string },
  ) {
    return this.familias.crearTutor(tenantId, familiaId, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/relaciones')
  @ApiOperation({ summary: 'Vincula tutor y alumno (RelacionTutorAlumno) de la misma familia' })
  vincular(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Body()
    body: {
      tutorId: string;
      alumnoId: string;
      parentesco: string;
      puedeConsentir?: boolean;
    },
  ) {
    return this.familias.vincularAlumno(tenantId, familiaId, body);
  }
}
