import { Body, Controller, Delete, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { CuentaAlumnoService } from './cuenta-alumno.service';
import { LoQueSigueService } from './lo-que-sigue.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/**
 * Abrir, ver y cerrar la cuenta propia de un alumno. Control escolar y
 * dirección; el resto del personal no reparte cuentas de menores.
 */
@ApiTags('cuenta-alumno')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Ambito('control-escolar')
@Controller('tenants/:tenantId/alumnos/:alumnoId/cuenta')
export class CuentaAlumnoController {
  constructor(private readonly cuentas: CuentaAlumnoService) {}

  @Get()
  @ApiOperation({ summary: 'Si el alumno tiene cuenta y si hoy se le puede abrir' })
  estado(@Param('tenantId') tenantId: string, @Param('alumnoId') alumnoId: string) {
    return this.cuentas.estado(tenantId, alumnoId);
  }

  @Auditar('alumno.cuenta.abrir')
  @Post()
  @ApiOperation({
    summary: 'Abre (o reabre) la cuenta del alumno; un menor necesita CUENTA_ALUMNO',
  })
  abrir(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { email?: string; password?: string },
  ) {
    return this.cuentas.abrir(tenantId, alumnoId, body ?? {});
  }

  @Auditar('alumno.cuenta.cerrar')
  @Delete()
  @ApiOperation({ summary: 'Apaga la cuenta del alumno (no la borra)' })
  cerrar(@Param('tenantId') tenantId: string, @Param('alumnoId') alumnoId: string) {
    return this.cuentas.cerrar(tenantId, alumnoId);
  }
}

/** Lo que ve el alumno con su propia sesión. */
@ApiTags('mi-aula')
@ApiBearerAuth('jwt')
@Roles('ALUMNO')
@Controller('tenants/:tenantId/mi-aula')
export class MiAulaController {
  constructor(
    private readonly cuentas: CuentaAlumnoService,
    private readonly loQueSigue: LoQueSigueService,
  ) {}

  @Get('lo-que-sigue')
  @ApiOperation({ summary: 'Vencida, vence hoy, pronto y calificaciones recientes' })
  pendientes(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    if (!quien.alumnoId) {
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    }
    return this.loQueSigue.deAlumno(tenantId, quien.alumnoId);
  }

  @Get()
  @ApiOperation({ summary: 'Mis cursos y tareas con mi entrega, nota y retroalimentación' })
  miAula(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    if (!quien.alumnoId) {
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    }
    return this.cuentas.miAula(tenantId, quien.alumnoId);
  }
}
