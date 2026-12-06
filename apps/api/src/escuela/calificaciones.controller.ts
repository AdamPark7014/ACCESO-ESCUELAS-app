import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { CalificacionesService } from './calificaciones.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

// F2-BOLETAS
@ApiTags('calificaciones')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class CalificacionesController {
  constructor(private readonly calificaciones: CalificacionesService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('calificaciones')
  @ApiOperation({ summary: 'Captura o actualiza una calificación (docente del curso o admin)' })
  upsert(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      alumnoId: string;
      cursoId: string;
      periodo: string;
      valor: number;
      comentario?: string;
    },
  ) {
    return this.calificaciones.upsert(tenantId, quien, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerBoletas)
  @Get('alumnos/:alumnoId/calificaciones')
  @ApiOperation({ summary: 'Lista calificaciones de un alumno (tutor: solo sus hijos)' })
  listarPorAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.calificaciones.listarPorAlumno(tenantId, alumnoId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerBoletas)
  @Get('boletas')
  @ApiOperation({
    summary:
      'Lista boletas. Tutor solo ve publicadas de sus hijos; el alumno con cuenta (de cualquier nivel), solo las publicadas suyas. No afirma certificación ni formato oficial SEP.',
  })
  listarBoletas(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
  ) {
    return this.calificaciones.listarBoletas(tenantId, quien, alumnoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerBoletas)
  @Get('alumnos/:alumnoId/boletas')
  @ApiOperation({ summary: 'Boletas de un alumno (tutor y alumno: solo publicadas; el alumno, solo las suyas)' })
  boletasDeAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.calificaciones.listarBoletas(tenantId, quien, alumnoId);
  }

  // S3-ACADEMICO
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerBoletas)
  @Get('ciclos/:cicloId/alumnos/:alumnoId/promedios')
  @ApiOperation({
    summary:
      'Promedio por periodo y calificación final del ciclo, derivados de lo capturado. Si los pesos no suman 1, dice por qué no hay final en vez de inventar un número. Tutor: solo sus hijos.',
  })
  promedios(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.calificaciones.promediosDeAlumno(tenantId, cicloId, alumnoId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePublicarBoletas)
  @Post('ciclos/:cicloId/boletas/publicar')
  @ApiOperation({
    summary:
      'Publica boletas del periodo (snapshot JSON). No afirma certificación ni formato oficial SEP.',
  })
  publicar(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { periodo: string },
  ) {
    return this.calificaciones.publicarBoleta(tenantId, cicloId, body.periodo, quien);
  }
}
