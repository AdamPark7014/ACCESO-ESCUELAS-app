import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { HorarioService } from './horario.service';

/**
 * Horario semanal y pase de lista por clase. Consultan todos los papeles del
 * aula (cada quien sus grupos); arma el horario dirección o control escolar;
 * pasa lista quien da la materia, o dirección.
 */
@ApiTags('horario')
@ApiBearerAuth('jwt')
@Controller('tenants/:tenantId')
export class HorarioController {
  constructor(private readonly horario: HorarioService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerHorario)
  @Get('horario')
  @ApiOperation({ summary: 'Horario. Maestro: sus grupos (mio=1: solo sus clases). Familia y alumno: su grupo.' })
  listar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('grupoId') grupoId?: string,
    @Query('mio') mio?: string,
  ) {
    return this.horario.listar(tenantId, quien, { grupoId, mio: mio === '1' || mio === 'true' });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEditarHorario)
  @Auditar('horario.crear')
  @Post('horario')
  @ApiOperation({ summary: 'Agrega un bloque. 409 con la lista de choques de grupo o de maestro.' })
  crear(@Param('tenantId') tenantId: string, @Body() cuerpo: unknown, @Usuario() quien: UsuarioActual) {
    return this.horario.crear(tenantId, cuerpo, new Date(), quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeEditarHorario)
  @Auditar('horario.borrar')
  @Delete('horario/:id')
  borrar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.horario.borrar(tenantId, id, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePasarListaClase)
  @Get('cursos/:cursoId/pase/:fecha')
  pase(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Param('fecha') fecha: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.horario.pase(tenantId, cursoId, fecha, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePasarListaClase)
  @Auditar('horario.pase')
  @Put('cursos/:cursoId/pase/:fecha')
  @ApiOperation({ summary: 'Guarda el pase de una clase. Maestro: hasta 7 días atrás. Ningún día futuro.' })
  guardarPase(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Param('fecha') fecha: string,
    @Usuario() quien: UsuarioActual,
    @Body() cuerpo: unknown,
  ) {
    return this.horario.guardarPase(tenantId, cursoId, fecha, quien, cuerpo);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerHorario)
  @Get('alumnos/:alumnoId/asistencia-por-materia')
  porMateria(@Param('tenantId') tenantId: string, @Param('alumnoId') alumnoId: string, @Usuario() quien: UsuarioActual) {
    return this.horario.resumenAlumno(tenantId, alumnoId, quien);
  }
}
