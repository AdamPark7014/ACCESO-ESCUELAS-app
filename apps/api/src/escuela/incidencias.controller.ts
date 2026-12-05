import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { IncidenciasService } from './incidencias.service';

/**
 * Conducta e incidencias. Leen dirección, prefectura y orientación (por su
 * ámbito), el maestro (lo suyo) y la familia (lo que se le avisó). Escriben
 * prefectura y dirección; el maestro y orientación levantan reportes y les dan
 * seguimiento (orientación, solo a los suyos y sin cerrar los de disciplina).
 * Todo queda en la bitácora, también las lecturas: es información de un menor.
 */
@ApiTags('incidencias')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeVerIncidencias)
@Controller('tenants/:tenantId/incidencias')
export class IncidenciasController {
  constructor(private readonly incidencias: IncidenciasService) {}

  @Auditar('incidencias.listar')
  @Get()
  @ApiOperation({ summary: 'Incidencias. Maestro: las suyas. Tutor: las de sus hijos que se le avisaron.' })
  listar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('estado') estado?: string,
    @Query('alumnoId') alumnoId?: string,
  ) {
    return this.incidencias.listar(tenantId, quien, { estado, alumnoId });
  }

  @Auditar('incidencias.leer')
  @Get(':id')
  detalle(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.incidencias.detalle(tenantId, id, quien);
  }

  // Escribir: prefectura (disciplina), dirección y, desde el 05-12-2026 (c), orientación: abre sus
  // casos y les da seguimiento. Cerrar uno de disciplina sigue siendo de prefectura y dirección.
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeReportarIncidencias)
  @Auditar('incidencias.crear')
  @Post()
  @ApiOperation({ summary: 'Levanta un reporte. Maestro: solo alumnos de sus grupos vigentes.' })
  crear(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Body() cuerpo: unknown) {
    return this.incidencias.crear(tenantId, quien, cuerpo);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeReportarIncidencias)
  @Auditar('incidencias.seguimiento')
  @Post(':id/seguimiento')
  seguimiento(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() cuerpo: { texto?: unknown },
  ) {
    return this.incidencias.seguimiento(tenantId, id, quien, cuerpo?.texto);
  }

  // Orientación llega aquí para cerrar SUS casos de orientación; el servicio le niega los de disciplina.
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('disciplina', 'orientacion')
  @Auditar('incidencias.cerrar')
  @Post(':id/cerrar')
  cerrar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() cuerpo: { cierre?: unknown },
  ) {
    return this.incidencias.cerrar(tenantId, id, quien, cuerpo?.cierre);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('disciplina')
  @Auditar('incidencias.avisar')
  @Post(':id/avisar')
  @ApiOperation({ summary: 'Avisa a los tutores del alumno (sin la descripción). Una sola vez.' })
  avisar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.incidencias.avisar(tenantId, id, quien);
  }

  @Roles('TUTOR')
  @Auditar('incidencias.enterado')
  @Post(':id/enterado')
  enterado(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.incidencias.enterado(tenantId, id, quien);
  }
}
