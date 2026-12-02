import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ActualizarAsignacionDto, AsignarDocenteDto, TerminarAsignacionDto } from './docentes.dto';
import { DocentesService } from './docentes.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

// S3-ACADEMICO
@ApiTags('docentes')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class DocentesController {
  constructor(private readonly docentes: DocentesService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('docentes/mis-cursos')
  @ApiOperation({
    summary: 'Los cursos que el usuario da HOY. Los vencidos por `hasta` no salen.',
  })
  misCursos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.docentes.misCursos(tenantId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('docentes/mi-bandeja')
  @ApiOperation({
    summary: 'Tareas de mis cursos vigentes con entregas, pendientes de calificar y matrícula.',
  })
  miBandeja(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.docentes.miBandeja(tenantId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('cursos/:cursoId/docentes')
  @ApiOperation({ summary: 'Quién da el curso, en qué papel y si sigue vigente.' })
  listar(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.docentes.listarDeCurso(tenantId, cursoId, quien);
  }

  @Auditar('docentes.asignar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cursos/:cursoId/docentes')
  @ApiOperation({ summary: 'Añade un docente al curso como titular, auxiliar o suplente.' })
  asignar(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: AsignarDocenteDto,
  ) {
    return this.docentes.asignar(tenantId, cursoId, quien, body);
  }

  @Auditar('docentes.actualizar-asignacion')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('docentes/asignaciones/:asignacionId')
  @ApiOperation({ summary: 'Cambia el papel o la vigencia de una asignación.' })
  actualizar(
    @Param('tenantId') tenantId: string,
    @Param('asignacionId') asignacionId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: ActualizarAsignacionDto,
  ) {
    return this.docentes.actualizar(tenantId, asignacionId, quien, body);
  }

  @Auditar('docentes.terminar-asignacion')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('docentes/asignaciones/:asignacionId/terminar')
  @ApiOperation({
    summary: 'Quita al docente del curso poniéndole `hasta`. La fila se conserva.',
  })
  terminar(
    @Param('tenantId') tenantId: string,
    @Param('asignacionId') asignacionId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: TerminarAsignacionDto,
  ) {
    return this.docentes.terminar(tenantId, asignacionId, quien, body?.hasta);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('docentes/migrar/vista-previa')
  @ApiOperation({ summary: 'Qué pasaría al migrar Curso.docenteUsuarioId. No escribe nada.' })
  vistaPrevia(@Param('tenantId') tenantId: string) {
    return this.docentes.vistaPreviaMigracion(tenantId);
  }

  @Auditar('docentes.migrar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('docentes/migrar')
  @ApiOperation({
    summary:
      'Pasa Curso.docenteUsuarioId a DocenteCurso con papel TITULAR. No toca el campo viejo.',
  })
  migrar(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.docentes.migrarDesdeCurso(tenantId, quien);
  }

  @Auditar('docentes.migrar-deshacer')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('docentes/migrar/deshacer')
  @ApiOperation({ summary: 'Borra las asignaciones TITULAR que salieron de la migración.' })
  deshacer(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.docentes.deshacerMigracion(tenantId, quien);
  }
}
