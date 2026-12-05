import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import {
  ActualizarPeriodoDto,
  CerrarPeriodoDto,
  CrearPeriodoDto,
  MigrarPeriodosDto,
  ReabrirPeriodoDto,
} from './periodos.dto';
import { PeriodosService } from './periodos.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

// S3-ACADEMICO
@ApiTags('periodos')
@ApiBearerAuth('jwt')
@Ambito('control-escolar')
@Controller('tenants/:tenantId')
export class PeriodosController {
  constructor(private readonly periodos: PeriodosService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito('control-escolar', 'academico', 'orientacion')
  @Get('ciclos/:cicloId/periodos')
  @ApiOperation({
    summary:
      'Periodos del ciclo con el veredicto de ponderación (si los pesos no suman 1, se dice).',
  })
  listar(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.periodos.listar(tenantId, cicloId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('ciclos/:cicloId/periodos')
  @ApiOperation({ summary: 'Da de alta un periodo. El nombre es la clave con la que se captura.' })
  crear(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: CrearPeriodoDto,
  ) {
    return this.periodos.crear(tenantId, cicloId, quien, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('periodos/:periodoId')
  @ApiOperation({ summary: 'Edita fechas, orden o peso de un periodo.' })
  actualizar(
    @Param('tenantId') tenantId: string,
    @Param('periodoId') periodoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: ActualizarPeriodoDto,
  ) {
    return this.periodos.actualizar(tenantId, periodoId, quien, body);
  }

  @Auditar('periodos.cerrar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('periodos/:periodoId/cerrar')
  @ApiOperation({ summary: 'Cierra el periodo: deja de aceptar calificaciones.' })
  cerrar(
    @Param('tenantId') tenantId: string,
    @Param('periodoId') periodoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: CerrarPeriodoDto,
  ) {
    return this.periodos.cerrar(tenantId, periodoId, quien, body?.motivo);
  }

  /**
   * El rastro lo deja `BitacoraInterceptor` con la clave `periodos.reabrir`:
   * usuario, rol, IP, ruta, cuerpo (motivo incluido) y resultado.
   */
  @Auditar('periodos.reabrir')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('periodos/:periodoId/reabrir')
  @ApiOperation({
    summary:
      'Reabre un periodo cerrado. Solo dirección o administración, y el motivo es obligatorio.',
  })
  reabrir(
    @Param('tenantId') tenantId: string,
    @Param('periodoId') periodoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: ReabrirPeriodoDto,
  ) {
    return this.periodos.reabrir(tenantId, periodoId, quien, body.motivo);
  }

  @Auditar('periodos.normalizar-pesos')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('ciclos/:cicloId/periodos/normalizar-pesos')
  @ApiOperation({
    summary:
      'Reparte el peso a partes iguales. Acción explícita: el servidor nunca normaliza por su cuenta.',
  })
  normalizar(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.periodos.normalizarPesos(tenantId, cicloId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('ciclos/:cicloId/periodos/migrar/vista-previa')
  @ApiOperation({
    summary: 'Qué haría la migración de las cadenas de periodo. No escribe nada.',
  })
  vistaPrevia(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.periodos.vistaPreviaMigracion(tenantId, cicloId, quien);
  }

  @Auditar('periodos.migrar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('ciclos/:cicloId/periodos/migrar')
  @ApiOperation({
    summary:
      'Crea los periodos a partir de las cadenas existentes y enlaza las boletas. No toca Boleta.periodo.',
  })
  migrar(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: MigrarPeriodosDto,
  ) {
    return this.periodos.migrar(tenantId, cicloId, quien, body ?? {});
  }

  @Auditar('periodos.migrar-deshacer')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('ciclos/:cicloId/periodos/migrar/deshacer')
  @ApiOperation({ summary: 'Deshace la migración: desenlaza boletas y borra los periodos vacíos.' })
  deshacer(
    @Param('tenantId') tenantId: string,
    @Param('cicloId') cicloId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.periodos.deshacerMigracion(tenantId, cicloId, quien);
  }
}
