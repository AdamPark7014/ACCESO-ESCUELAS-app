import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ActualizarMateriaDto, CrearMateriaDto, EnlazarCursoMateriaDto } from './materias.dto';
import { MateriasService } from './materias.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

// S3-ACADEMICO
@ApiTags('materias')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class MateriasController {
  constructor(private readonly materias: MateriasService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('materias')
  @ApiOperation({ summary: 'Catálogo de materias del plantel con sus cursos.' })
  listar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('soloActivas') soloActivas?: string,
  ) {
    return this.materias.listar(tenantId, {
      soloActivas: soloActivas === 'true',
      quien,
    });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('materias')
  @ApiOperation({ summary: 'Da de alta una materia.' })
  crear(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: CrearMateriaDto,
  ) {
    return this.materias.crear(tenantId, quien, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('materias/:materiaId')
  @ApiOperation({ summary: 'Edita o da de baja una materia del catálogo.' })
  actualizar(
    @Param('tenantId') tenantId: string,
    @Param('materiaId') materiaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: ActualizarMateriaDto,
  ) {
    return this.materias.actualizar(tenantId, materiaId, quien, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('materias/:materiaId/promedio')
  @ApiOperation({
    summary:
      'Promedio de la materia en todo el plantel (una dirección con nivel o carrera, solo en sus grupos). Es la pregunta que el texto libre no dejaba hacer.',
  })
  promedio(
    @Param('tenantId') tenantId: string,
    @Param('materiaId') materiaId: string,
    @Usuario() quien: UsuarioActual,
    @Query('periodo') periodo?: string,
  ) {
    return this.materias.promedioDelPlantel(tenantId, materiaId, periodo, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('cursos/:cursoId/materia')
  @ApiOperation({ summary: 'Enlaza un curso con una materia. `materiaId: null` lo desenlaza.' })
  enlazar(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: EnlazarCursoMateriaDto,
  ) {
    return this.materias.enlazarCurso(tenantId, cursoId, quien, body.materiaId ?? null);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('materias/derivar-de-cursos/vista-previa')
  @ApiOperation({ summary: 'Qué catálogo saldría de los nombres de curso. No escribe nada.' })
  vistaPrevia(@Param('tenantId') tenantId: string) {
    return this.materias.vistaPreviaDerivacion(tenantId);
  }

  @Auditar('materias.derivar-de-cursos')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('materias/derivar-de-cursos')
  @ApiOperation({
    summary: 'Crea el catálogo desde los nombres de curso y enlaza Curso.materiaId.',
  })
  derivar(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.materias.derivarDeCursos(tenantId, quien);
  }

  @Auditar('materias.derivar-deshacer')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('materias/derivar-de-cursos/deshacer')
  @ApiOperation({ summary: 'Desenlaza los cursos y borra las materias que queden sin uso.' })
  deshacer(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.materias.deshacerDerivacion(tenantId, quien);
  }
}
