import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AlumnosService } from './alumnos.service';
import { CuentaAlumnoService } from './cuenta-alumno.service';
import { LoQueSigueService } from './lo-que-sigue.service';
import { NotificacionesService } from './notificaciones.service';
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
  constructor(
    private readonly cuentas: CuentaAlumnoService,
    private readonly alumnos: AlumnosService,
  ) {}

  // Una dirección con nivel o carrera solo toca la cuenta de SUS alumnos (decisión a, 05-12-2026): abrir la
  // cuenta con un correo y una contraseña propios es entrar como ese alumno.
  @Get()
  @ApiOperation({ summary: 'Si el alumno tiene cuenta y si hoy se le puede abrir' })
  async estado(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.cuentas.estado(tenantId, alumnoId);
  }

  @Auditar('alumno.cuenta.abrir')
  @Post()
  @ApiOperation({
    summary: 'Abre (o reabre) la cuenta del alumno; un menor necesita CUENTA_ALUMNO',
  })
  async abrir(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { email?: string; password?: string },
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.cuentas.abrir(tenantId, alumnoId, body ?? {});
  }

  @Auditar('alumno.cuenta.cerrar')
  @Delete()
  @ApiOperation({ summary: 'Apaga la cuenta del alumno (no la borra)' })
  async cerrar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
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
    private readonly avisos: NotificacionesService,
  ) {}

  /** El alumno de la sesión, o 403: sus avisos son de su cuenta, nunca de un `alumnoId` que mande la pantalla. */
  private alumnoDe(quien: UsuarioActual): string {
    if (!quien.alumnoId) {
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    }
    return quien.alumnoId;
  }

  @Get('avisos')
  @ApiOperation({ summary: 'Mis avisos: tarea nueva, calificación, boleta y mensajes (A-01)' })
  misAvisos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.avisos.listarDeAlumno(tenantId, this.alumnoDe(quien));
  }

  @Patch('avisos/:avisoId/leer')
  @ApiOperation({ summary: 'Marca leído un aviso mío; uno ajeno es un 404' })
  leerAviso(
    @Param('tenantId') tenantId: string,
    @Param('avisoId') avisoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.avisos.marcarLeidaDeAlumno(tenantId, this.alumnoDe(quien), avisoId);
  }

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
