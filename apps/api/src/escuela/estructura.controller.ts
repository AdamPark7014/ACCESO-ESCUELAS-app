import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { CrearCicloDto, CrearGrupoDto, EditarCicloDto, EditarGrupoDto } from './dto/estructura.dto';
import { EstructuraService } from './estructura.service';

/**
 * Ciclos y grupos del colegio. Mismo ámbito que Carreras: administración, rectoría y control escolar sobre todo
 * el plantel, y una dirección con nivel o carrera solo sobre sus grupos (el servicio lo recorta).
 */
@ApiTags('estructura')
@ApiBearerAuth('jwt')
// @Roles va primero: `contrato-api.spec.ts` lee el par @Roles → @Ambito para comparar con la matriz de capacidades.
@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
@Controller('tenants/:tenantId/estructura')
export class EstructuraController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  @ApiOperation({ summary: 'Ciclos con sus conteos, grupos con alumnos y cursos, y carreras activas' })
  resumen(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.estructura.resumen(tenantId, quien);
  }

  @Auditar('estructura.ciclo-crear')
  @Post('ciclos')
  @ApiOperation({ summary: 'Crea un ciclo escolar (vigente si es el primero del colegio)' })
  crearCiclo(@Param('tenantId') t: string, @Body() dto: CrearCicloDto, @Usuario() quien: UsuarioActual) {
    return this.estructura.crearCiclo(t, dto, quien);
  }

  @Auditar('estructura.ciclo-editar')
  @Patch('ciclos/:cicloId')
  @ApiOperation({ summary: 'Cambia nombre o fechas de un ciclo que no se ha cerrado' })
  editarCiclo(
    @Param('tenantId') t: string,
    @Param('cicloId') cicloId: string,
    @Body() dto: EditarCicloDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.estructura.editarCiclo(t, cicloId, dto, quien);
  }

  @Auditar('estructura.ciclo-activar')
  @Post('ciclos/:cicloId/activar')
  @ApiOperation({ summary: 'Hace vigente a este ciclo y cierra el que lo era' })
  activarCiclo(@Param('tenantId') t: string, @Param('cicloId') cicloId: string, @Usuario() quien: UsuarioActual) {
    return this.estructura.activarCiclo(t, cicloId, quien);
  }

  @Auditar('estructura.ciclo-cerrar')
  @Post('ciclos/:cicloId/cerrar')
  @ApiOperation({ summary: 'Cierra un ciclo (no vuelve a abrirse)' })
  cerrarCiclo(@Param('tenantId') t: string, @Param('cicloId') cicloId: string, @Usuario() quien: UsuarioActual) {
    return this.estructura.cerrarCiclo(t, cicloId, quien);
  }

  @Auditar('estructura.grupo-crear')
  @Post('grupos')
  @ApiOperation({ summary: 'Crea un grupo: nivel, grado, letra, carrera (universidad) y cupo; el nombre se genera' })
  crearGrupo(@Param('tenantId') t: string, @Body() dto: CrearGrupoDto, @Usuario() quien: UsuarioActual) {
    return this.estructura.crearGrupo(t, dto, quien);
  }

  @Auditar('estructura.grupo-editar')
  @Patch('grupos/:grupoId')
  @ApiOperation({ summary: 'Cambia grado, letra, carrera o cupo de un grupo' })
  editarGrupo(
    @Param('tenantId') t: string,
    @Param('grupoId') grupoId: string,
    @Body() dto: EditarGrupoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.estructura.editarGrupo(t, grupoId, dto, quien);
  }

  @Auditar('estructura.grupo-archivar')
  @Post('grupos/:grupoId/archivar')
  @ApiOperation({ summary: 'Archiva un grupo sin alumnos activos ni cursos' })
  archivarGrupo(@Param('tenantId') t: string, @Param('grupoId') grupoId: string, @Usuario() quien: UsuarioActual) {
    return this.estructura.archivarGrupo(t, grupoId, quien);
  }

  @Auditar('estructura.grupo-restaurar')
  @Post('grupos/:grupoId/restaurar')
  @ApiOperation({ summary: 'Saca un grupo del archivo' })
  restaurarGrupo(@Param('tenantId') t: string, @Param('grupoId') grupoId: string, @Usuario() quien: UsuarioActual) {
    return this.estructura.restaurarGrupo(t, grupoId, quien);
  }
}
