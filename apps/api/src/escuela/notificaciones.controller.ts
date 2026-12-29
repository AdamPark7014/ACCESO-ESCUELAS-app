import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { DespachadorAvisosService } from './avisos/despachador.service';
import { RegistrarDispositivoDto, RetirarDispositivoDto } from './avisos/dispositivos.dto';
import { DispositivosService } from './avisos/dispositivos.service';
import { GuardarPreferenciaDto } from './avisos/preferencias.dto';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { ResumenDiarioService } from './resumen-diario.service';
import { esTipoAviso, TIPOS_AVISO, type TipoAviso } from './mensajeria/puerto';
import { NotificacionesService } from './notificaciones.service';
import { AMBITOS } from '@escuela/dominio';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { PlantelEnteroGuard } from '../auth/guards/plantel-entero.guard';

/**
 * Avisos: preferencia de canal de la familia y estado de la cola.
 *
 * El TUTOR solo toca lo suyo; el `tutorId` de la consulta lo ignora si no
 * coincide con el de su token. Dirección y administración pueden inspeccionar
 * la preferencia de cualquier familia y ver qué avisos no salieron y por qué,
 * que es la pregunta que llega por teléfono: «a mí nunca me avisaron».
 */
@ApiTags('escuela')
@Ambito('gobierno')
@Controller('tenants/:tenantId/avisos')
export class NotificacionesController {
  constructor(
    private readonly preferencias: PreferenciasAvisoService,
    private readonly despachador: DespachadorAvisosService,
    private readonly avisos: NotificacionesService,
    private readonly resumenDiario: ResumenDiarioService,
    private readonly dispositivos: DispositivosService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITOS)
  @Get('preferencias')
  @ApiOperation({
    summary: 'Preferencia de canal por tipo de aviso, ya resuelta con las omisiones',
  })
  async listar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    const tutorId = resolverTutorId(quien, tutorIdQuery);
    if (tutorIdQuery) await this.preferencias.exigirPuedeConfigurar(tenantId, quien, tutorId);
    return this.preferencias.listar(tenantId, tutorId);
  }

  @Auditar('avisos.preferencias.guardar')
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITOS)
  @Put('preferencias/:tipo')
  @ApiOperation({
    summary: 'Fija los canales de un tipo de aviso. Arreglo vacío = no lo quiero',
  })
  async guardar(
    @Param('tenantId') tenantId: string,
    @Param('tipo') tipo: string,
    @Body() cuerpo: GuardarPreferenciaDto,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    const tutorId = resolverTutorId(quien, tutorIdQuery);
    if (tutorIdQuery) await this.preferencias.exigirPuedeConfigurar(tenantId, quien, tutorId);
    return this.preferencias.guardar(tenantId, tutorId, exigirTipo(tipo), cuerpo.canales);
  }

  @Auditar('avisos.preferencias.restablecer')
  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITOS)
  @Delete('preferencias/:tipo')
  @ApiOperation({ summary: 'Borra la elección y vuelve a los canales por omisión' })
  async restablecer(
    @Param('tenantId') tenantId: string,
    @Param('tipo') tipo: string,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    const tutorId = resolverTutorId(quien, tutorIdQuery);
    if (tutorIdQuery) await this.preferencias.exigirPuedeConfigurar(tenantId, quien, tutorId);
    return this.preferencias.restablecer(tenantId, tutorId, exigirTipo(tipo));
  }

  @Roles('TUTOR')
  @Ambito(...AMBITOS)
  @Post('dispositivos')
  @ApiOperation({ summary: 'Este teléfono recibe las notificaciones de la cuenta con sesión' })
  registrarDispositivo(
    @Param('tenantId') tenantId: string,
    @Body() cuerpo: RegistrarDispositivoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.dispositivos.registrar(tenantId, quien.id, cuerpo);
  }

  /** `POST` y no `DELETE …/:token`: el token no viaja en la URL, que se queda en los registros. */
  @Roles('TUTOR')
  @Ambito(...AMBITOS)
  @Post('dispositivos/retirar')
  @ApiOperation({ summary: 'Este teléfono deja de recibir (al cerrar sesión)' })
  retirarDispositivo(@Body() cuerpo: RetirarDispositivoDto, @Usuario() quien: UsuarioActual) {
    return this.dispositivos.retirar(quien.id, cuerpo.token);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cola')
  @ApiOperation({ summary: 'Estado de la cola de avisos y los últimos que no salieron' })
  cola(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.avisos.resumenDeCola(tenantId, quien);
  }

  @Auditar('avisos.cola.reintentar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cola/:id/reintentar')
  @ApiOperation({
    summary: 'Vuelve a PENDIENTE un FALLIDO sin enviadaEn. Nunca reenvía lo ya entregado.',
  })
  reintentar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.avisos.reintentarFallido(tenantId, id, quien);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cola/despachar')
  @ApiOperation({
    summary: 'Fuerza una pasada del despachador sin esperar al minuto del cron',
  })
  despachar() {
    // Sin tenantId: el despachador trabaja la cola completa bajo su candado.
    // Forzarlo por plantel abriría la puerta a dos pasadas simultáneas.
    return this.despachador.despachar();
  }


  /**
   * Encola hoy el resumen de las 7 pm de este plantel. El cron solo corre con `RESUMEN_DIARIO_ACTIVO=true`;
   * esta ruta es el disparo manual del piloto. Idempotente: un resumen por tutor y día.
   */
  @Auditar('avisos.resumen-diario.ejecutar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @UseGuards(PlantelEnteroGuard)
  @Post('resumen-diario')
  @ApiOperation({ summary: 'Encola el resumen del día (entrada, clases, tareas para mañana, calificaciones) a cada tutor' })
  ejecutarResumenDiario(@Param('tenantId') tenantId: string) {
    return this.resumenDiario.ejecutar(tenantId);
  }

}

function exigirTipo(tipo: string): TipoAviso {
  const arriba = (tipo ?? '').toUpperCase();
  if (!esTipoAviso(arriba)) {
    throw new BadRequestException(
      `Tipo de aviso desconocido: "${tipo}". Válidos: ${TIPOS_AVISO.join(', ')}.`,
    );
  }
  return arriba;
}

/**
 * Mismo criterio que el portal de familia: un TUTOR solo puede tocar su
 * expediente, y el `?tutorId=` de la consulta no le sirve para ver otro.
 */
export function resolverTutorId(usuario: UsuarioActual, tutorIdQuery?: string): string {
  if (usuario.rol === 'TUTOR') {
    if (!usuario.tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    if (tutorIdQuery && tutorIdQuery !== usuario.tutorId) {
      throw new ForbiddenException('No puedes consultar otra familia');
    }
    return usuario.tutorId;
  }
  if (tutorIdQuery) return tutorIdQuery;
  if (usuario.tutorId) return usuario.tutorId;
  throw new ForbiddenException(
    'Indica tutorId en la consulta (solo ADMIN/DIRECTOR pueden listar por tutor)',
  );
}
