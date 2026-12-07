import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { UnidadesService } from './unidades.service';

/**
 * Tanda 2 (07-12-2026) — constructor de curso por unidades. Solo personal: el alumno y la familia ven las
 * unidades publicadas dentro de `GET cursos/:cursoId`, que ya las filtra.
 */
@ApiTags('aula')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class UnidadesController {
  constructor(private readonly unidades: UnidadesService) {}

  @Get('cursos/:cursoId/constructor')
  @ApiOperation({ summary: 'Unidades del curso con sus elementos en orden, y lo que no tiene unidad' })
  constructorDeCurso(@Param('tenantId') tenantId: string, @Param('cursoId') cursoId: string, @Usuario() quien: UsuarioActual) {
    return this.unidades.armado(tenantId, cursoId, quien);
  }

  @Auditar('aula.unidad.crear')
  @Post('cursos/:cursoId/unidades')
  crear(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { titulo?: string; iniciaEn?: string | null; terminaEn?: string | null; pesoPct?: number | null },
  ) {
    return this.unidades.crearUnidad(tenantId, cursoId, quien, body ?? {});
  }

  @Auditar('aula.unidad.ordenar')
  @Put('cursos/:cursoId/unidades/orden')
  ordenar(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { ids?: string[] },
  ) {
    return this.unidades.ordenarUnidades(tenantId, cursoId, quien, body?.ids);
  }

  @Auditar('aula.unidad.editar')
  @Patch('unidades/:unidadId')
  editar(
    @Param('tenantId') tenantId: string,
    @Param('unidadId') unidadId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { titulo?: string; iniciaEn?: string | null; terminaEn?: string | null; pesoPct?: number | null },
  ) {
    return this.unidades.editarUnidad(tenantId, unidadId, quien, body ?? {});
  }

  @Auditar('aula.unidad.borrar')
  @Delete('unidades/:unidadId')
  borrar(@Param('tenantId') tenantId: string, @Param('unidadId') unidadId: string, @Usuario() quien: UsuarioActual) {
    return this.unidades.borrarUnidad(tenantId, unidadId, quien);
  }

  @Auditar('aula.unidad.publicar')
  @Post('unidades/:unidadId/publicar')
  @ApiOperation({ summary: 'Publica la unidad ahora o la programa (cuando = ISO); avisa de sus tareas al publicarse' })
  publicar(
    @Param('tenantId') tenantId: string,
    @Param('unidadId') unidadId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { cuando?: string | null },
  ) {
    return this.unidades.publicar(tenantId, unidadId, quien, body?.cuando ?? null);
  }

  @Auditar('aula.unidad.despublicar')
  @Post('unidades/:unidadId/despublicar')
  despublicar(@Param('tenantId') tenantId: string, @Param('unidadId') unidadId: string, @Usuario() quien: UsuarioActual) {
    return this.unidades.despublicar(tenantId, unidadId, quien);
  }

  @Auditar('aula.elemento.mover')
  @Post('cursos/:cursoId/mover')
  @ApiOperation({ summary: 'Lleva una tarea o material a una unidad y posición; ajusta la fecha si cae fuera' })
  mover(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { tipo?: string; id?: string; unidadId?: string | null; indice?: number; ajustarFecha?: boolean },
  ) {
    return this.unidades.mover(tenantId, cursoId, quien, body ?? {});
  }

  @Get('tareas/:tareaId/cambio-de-fecha')
  @ApiOperation({ summary: 'Antes de mover la fecha en el calendario: cuántos alumnos, entregas y prórrogas afecta' })
  previaDeFecha(@Param('tenantId') tenantId: string, @Param('tareaId') tareaId: string, @Usuario() quien: UsuarioActual) {
    return this.unidades.previaDeFecha(tenantId, tareaId, quien);
  }

  @Auditar('aula.tarea.cambiar-fecha')
  @Post('tareas/:tareaId/cambiar-fecha')
  @ApiOperation({ summary: 'Mueve la fecha de entrega desde el calendario del curso y avisa a alumnos y familias' })
  cambiarFecha(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { venceEn?: string; avisar?: boolean },
  ) {
    return this.unidades.cambiarFecha(tenantId, tareaId, quien, body ?? {});
  }

  /* ── Plantillas ── */

  @Get('plantillas-curso')
  plantillas(@Param('tenantId') tenantId: string, @Query('materiaId') materiaId?: string) {
    return this.unidades.plantillas(tenantId, materiaId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.plantilla.crear')
  @Post('plantillas-curso')
  crearPlantilla(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string; materiaId?: string | null; unidades?: unknown },
  ) {
    return this.unidades.crearPlantilla(tenantId, quien, body ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.plantilla.editar')
  @Patch('plantillas-curso/:plantillaId')
  editarPlantilla(
    @Param('tenantId') tenantId: string,
    @Param('plantillaId') plantillaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string; unidades?: unknown },
  ) {
    return this.unidades.editarPlantilla(tenantId, plantillaId, quien, body ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.plantilla.borrar')
  @Delete('plantillas-curso/:plantillaId')
  borrarPlantilla(@Param('tenantId') tenantId: string, @Param('plantillaId') plantillaId: string, @Usuario() quien: UsuarioActual) {
    return this.unidades.borrarPlantilla(tenantId, plantillaId, quien);
  }

  @Auditar('aula.plantilla.aplicar')
  @Post('cursos/:cursoId/aplicar-plantilla')
  aplicar(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { plantillaId?: string },
  ) {
    return this.unidades.aplicarPlantilla(tenantId, cursoId, quien, String(body?.plantillaId ?? ''));
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.plantilla.desde-curso')
  @Post('cursos/:cursoId/guardar-como-plantilla')
  guardarComoPlantilla(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string },
  ) {
    return this.unidades.guardarComoPlantilla(tenantId, cursoId, quien, body?.nombre);
  }
}
