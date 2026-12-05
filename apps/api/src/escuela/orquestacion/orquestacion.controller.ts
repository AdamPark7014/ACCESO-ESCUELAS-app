import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { AlertasAccesoService } from './alertas-acceso.service';
import {
  AtenderAlertaDto,
  ListarAlertasDto,
  ReglaAccesoDto,
  SimularPasoDto,
} from './orquestacion.dto';
import { ReglasAccesoService } from './reglas-acceso.service';
import { Ambito } from '../../auth/decoradores/ambito.decorator';

/**
 * Reglas de acceso del plantel: la orquestación que cada colegio parametriza.
 *
 * Quién puede:
 *  - Configurar (crear, editar, borrar): ADMIN y DIRECTOR. Una regla cambia
 *    cómo cuenta la puntualidad de un nivel entero y qué avisos reciben las
 *    familias; es una decisión de dirección, y va a bitácora.
 *  - Ver y simular: además OPERADOR, para que la caseta entienda por qué
 *    salta una alerta. RECEPCIÓN y DOCENTE no: no operan la puerta.
 */
@ApiTags('orquestación de acceso')
@ApiBearerAuth('jwt')
@Ambito('acceso', 'disciplina')
@Controller('tenants/:tenantId/reglas-acceso')
export class ReglasAccesoController {
  constructor(private readonly reglas: ReglasAccesoService) {}

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({ summary: 'Reglas del plantel, con sus alertas abiertas' })
  listar(@Param('tenantId') tenantId: string) {
    return this.reglas.listar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Get('plantillas')
  @ApiOperation({ summary: 'Plantillas para arrancar, marcando las que ya se usaron' })
  plantillas(@Param('tenantId') tenantId: string) {
    return this.reglas.plantillasDelPlantel(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Post('simular')
  @ApiOperation({ summary: 'Qué pasaría con un paso hipotético, con la traza de cada regla' })
  simular(@Param('tenantId') tenantId: string, @Body() dto: SimularPasoDto, @Usuario() quien: UsuarioActual) {
    return this.reglas.simular(tenantId, dto, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('reglas-acceso.crear')
  @Ambito('gobierno')
  @Post()
  @ApiOperation({ summary: 'Crea una regla' })
  crear(
    @Param('tenantId') tenantId: string,
    @Body() dto: ReglaAccesoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.reglas.crear(tenantId, dto, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('reglas-acceso.desde-plantilla')
  @Ambito('gobierno')
  @Post('plantillas/:clave')
  @ApiOperation({ summary: 'Crea una regla a partir de una plantilla' })
  desdePlantilla(
    @Param('tenantId') tenantId: string,
    @Param('clave') clave: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.reglas.desdePlantilla(tenantId, clave, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('reglas-acceso.actualizar')
  @Ambito('gobierno')
  @Patch(':id')
  @ApiOperation({ summary: 'Edita, prende o apaga una regla' })
  actualizar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: ReglaAccesoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.reglas.actualizar(tenantId, id, dto, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('reglas-acceso.eliminar')
  @Ambito('gobierno')
  @Delete(':id')
  @ApiOperation({ summary: 'Borra una regla; sus alertas se conservan' })
  eliminar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.reglas.eliminar(tenantId, id, quien);
  }
}

/**
 * Alertas de puerta. Las ve y las atiende quien está en la puerta (OPERADOR,
 * RECEPCIÓN) y quien responde por ella (ADMIN, DIRECTOR).
 */
@ApiTags('orquestación de acceso')
@ApiBearerAuth('jwt')
@Ambito('acceso', 'disciplina')
@Controller('tenants/:tenantId/alertas-acceso')
export class AlertasAccesoController {
  constructor(private readonly alertas: AlertasAccesoService) {}

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({ summary: 'Alertas, por omisión las abiertas, de la más urgente a la menos' })
  listar(@Param('tenantId') tenantId: string, @Query() f: ListarAlertasDto, @Usuario() quien: UsuarioActual) {
    return this.alertas.listar(tenantId, f, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get('resumen')
  @ApiOperation({ summary: 'Contador de abiertas por severidad y total de hoy' })
  resumen(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.alertas.resumen(tenantId, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Auditar('alertas-acceso.atender')
  @Patch(':id')
  @ApiOperation({ summary: 'Atiende o descarta una alerta, con nota' })
  atender(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: AtenderAlertaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.alertas.atender(tenantId, id, dto, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('alertas-acceso.atender-todas')
  @Post('atender-todas')
  @ApiOperation({ summary: 'Cierra de golpe todas las abiertas' })
  atenderTodas(
    @Param('tenantId') tenantId: string,
    @Body() dto: AtenderAlertaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.alertas.atenderTodas(tenantId, dto, quien);
  }
}
