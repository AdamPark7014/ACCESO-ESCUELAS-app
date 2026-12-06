import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { LibroService } from './libro.service';
import { PortalFamiliaService } from './portal-familia.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/** Libro de calificaciones ponderado. */
@ApiTags('libro')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class LibroController {
  constructor(
    private readonly libro: LibroService,
    private readonly familia: PortalFamiliaService,
  ) {}

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cursos/:cursoId/libro')
  @ApiOperation({ summary: 'Alumnos × tareas del periodo, con promedio por categoría y sugerido' })
  verLibro(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Query('periodoId') periodoId?: string,
  ) {
    return this.libro.libro(tenantId, cursoId, quien, periodoId);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cursos/:cursoId/categorias')
  categorias(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.libro.categorias(tenantId, cursoId, quien);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('libro.categoria.guardar')
  @Post('cursos/:cursoId/categorias')
  @ApiOperation({
    summary: 'Crea o edita (con id) una categoría y su peso; los pesos suman hasta 100',
  })
  guardarCategoria(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { id?: string; nombre?: string; peso?: number; orden?: number },
  ) {
    return this.libro.guardarCategoria(tenantId, cursoId, quien, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('libro.categoria.borrar')
  @Delete('cursos/:cursoId/categorias/:id')
  borrarCategoria(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.libro.borrarCategoria(tenantId, cursoId, id, quien);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('libro.tarea.categoria')
  @Patch('tareas/:tareaId/categoria')
  asignarCategoria(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { categoriaId?: string | null },
  ) {
    return this.libro.asignarCategoria(
      tenantId,
      tareaId,
      body?.categoriaId ? String(body.categoriaId) : null,
      quien,
    );
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('libro.exentar')
  @Put('tareas/:tareaId/exentas/:alumnoId')
  @ApiOperation({ summary: 'Exenta (o deja de exentar) a un alumno de una tarea' })
  exentar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { exenta?: boolean },
  ) {
    const exenta = !(body?.exenta === false || String(body?.exenta) === 'false');
    return this.libro.exentar(tenantId, tareaId, alumnoId, exenta, quien);
  }

  @Roles('ALUMNO')
  @Get('mi-aula/promedios')
  @ApiOperation({ summary: 'Mi promedio en cada materia del periodo actual' })
  misPromedios(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    if (!quien.alumnoId)
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    return this.libro.promediosDeAlumno(tenantId, quien.alumnoId);
  }

  @Roles('ALUMNO')
  @Get('mi-aula/calificaciones')
  @ApiOperation({
    summary:
      'Mis calificaciones: por materia, cada tarea del periodo con lo publicado y el promedio en vivo (el del libro, no el de la boleta)',
  })
  misCalificaciones(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    if (!quien.alumnoId)
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    return this.libro.calificacionesDeAlumno(tenantId, quien.alumnoId);
  }

  @Roles('TUTOR')
  @Get('familia/hijos/:alumnoId/promedios')
  @ApiOperation({ summary: 'Promedio de un hijo en cada materia del periodo actual' })
  async promediosDeHijo(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirHijoQueSeVe(tenantId, alumnoId, quien);
    return this.libro.promediosDeAlumno(tenantId, alumnoId);
  }

  /**
   * Las calificaciones de un hijo tarea por tarea: lo mismo que el alumno ve en
   * «Mis calificaciones» (`mi-aula/calificaciones`), para que la familia lo vea
   * en la app igual que en la web. Mismo candado que los promedios.
   */
  @Roles('TUTOR')
  @Get('familia/hijos/:alumnoId/calificaciones')
  @ApiOperation({ summary: 'Calificaciones de un hijo: por materia, cada tarea del periodo con lo publicado' })
  async calificacionesDeHijo(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirHijoQueSeVe(tenantId, alumnoId, quien);
    return this.libro.calificacionesDeAlumno(tenantId, alumnoId);
  }

  /** Que sea hijo del tutor de la sesión y que no sea de universidad. */
  private async exigirHijoQueSeVe(tenantId: string, alumnoId: string, quien: UsuarioActual) {
    const relacion = await this.familia.exigirAlumnoDelTutor(
      tenantId,
      this.familia.resolverTutorId(quien),
      alumnoId,
    );
    // En universidad el alumno decide quién ve sus datos (decisión de Adam 01-12).
    if (relacion.alumno.nivel === 'UNIVERSIDAD') {
      throw new ForbiddenException('En universidad el alumno decide quién ve sus calificaciones.');
    }
  }
}
