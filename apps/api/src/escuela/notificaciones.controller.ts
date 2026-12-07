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
import { GuardarPreferenciaDto } from './avisos/preferencias.dto';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { DigestSemanalService } from './digest-semanal.service';
import { FaltaAClaseService } from './falta-a-clase.service';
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
    private readonly digest: DigestSemanalService,
    private readonly resumenDiario: ResumenDiarioService,
    private readonly faltaAClase: FaltaAClaseService,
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

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cola')
  @ApiOperation({ summary: 'Estado de la cola de avisos y los últimos que no salieron' })
  cola(@Param('tenantId') tenantId: string) {
    return this.avisos.resumenDeCola(tenantId);
  }

  @Auditar('avisos.cola.reintentar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cola/:id/reintentar')
  @ApiOperation({
    summary: 'Vuelve a PENDIENTE un FALLIDO sin enviadaEn. Nunca reenvía lo ya entregado.',
  })
  reintentar(@Param('tenantId') tenantId: string, @Param('id') id: string) {
    return this.avisos.reintentarFallido(tenantId, id);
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
   * Encola el digest semanal de este plantel (Bergman & Chan).
   * El cron solo corre con `DIGEST_SEMANAL_ACTIVO=true`; esta ruta es el
   * disparo manual del piloto, igual que inasistencia.
   */
  @Auditar('avisos.digest.ejecutar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  // Encola un resumen por cada tutor del plantel: una dirección con nivel o carrera no lo dispara (decisión a).
  @UseGuards(PlantelEnteroGuard)
  @Post('digest-semanal')
  @ApiOperation({ summary: 'Encola el resumen semanal (faltas + califs + entregas) a cada tutor' })
  ejecutarDigest(@Param('tenantId') tenantId: string) {
    return this.digest.ejecutar(tenantId);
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

  /**
   * Revisa ya las faltas del pase de lista de hoy contra el torniquete («entró pero no está en clase»).
   * El cron corre cada 5 minutos solo con `FALTA_A_CLASE_ACTIVO=true`. Idempotente.
   */
  @Auditar('avisos.falta-a-clase.ejecutar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @UseGuards(PlantelEnteroGuard)
  @Post('falta-a-clase')
  @ApiOperation({ summary: 'Cruza las faltas de clase de hoy con la puerta: alerta a prefectura y avisa a la familia' })
  ejecutarFaltaAClase(@Param('tenantId') tenantId: string) {
    return this.faltaAClase.ejecutar(tenantId);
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
