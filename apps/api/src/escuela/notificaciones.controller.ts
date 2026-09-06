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
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { DespachadorAvisosService } from './avisos/despachador.service';
import { GuardarPreferenciaDto } from './avisos/preferencias.dto';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { esTipoAviso, TIPOS_AVISO, type TipoAviso } from './mensajeria/puerto';
import { NotificacionesService } from './notificaciones.service';

/**
 * Avisos: preferencia de canal de la familia y estado de la cola.
 *
 * El TUTOR solo toca lo suyo; el `tutorId` de la consulta lo ignora si no
 * coincide con el de su token. Dirección y administración pueden inspeccionar
 * la preferencia de cualquier familia y ver qué avisos no salieron y por qué,
 * que es la pregunta que llega por teléfono: «a mí nunca me avisaron».
 */
@ApiTags('escuela')
@Controller('tenants/:tenantId/avisos')
export class NotificacionesController {
  constructor(
    private readonly preferencias: PreferenciasAvisoService,
    private readonly despachador: DespachadorAvisosService,
    private readonly avisos: NotificacionesService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Get('preferencias')
  @ApiOperation({
    summary: 'Preferencia de canal por tipo de aviso, ya resuelta con las omisiones',
  })
  listar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    return this.preferencias.listar(tenantId, resolverTutorId(quien, tutorIdQuery));
  }

  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Put('preferencias/:tipo')
  @ApiOperation({
    summary: 'Fija los canales de un tipo de aviso. Arreglo vacío = no lo quiero',
  })
  guardar(
    @Param('tenantId') tenantId: string,
    @Param('tipo') tipo: string,
    @Body() cuerpo: GuardarPreferenciaDto,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    return this.preferencias.guardar(
      tenantId,
      resolverTutorId(quien, tutorIdQuery),
      exigirTipo(tipo),
      cuerpo.canales,
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'TUTOR', 'SUPER_ADMIN')
  @Delete('preferencias/:tipo')
  @ApiOperation({ summary: 'Borra la elección y vuelve a los canales por omisión' })
  restablecer(
    @Param('tenantId') tenantId: string,
    @Param('tipo') tipo: string,
    @Usuario() quien: UsuarioActual,
    @Query('tutorId') tutorIdQuery?: string,
  ) {
    return this.preferencias.restablecer(
      tenantId,
      resolverTutorId(quien, tutorIdQuery),
      exigirTipo(tipo),
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cola')
  @ApiOperation({ summary: 'Estado de la cola de avisos y los últimos que no salieron' })
  cola(@Param('tenantId') tenantId: string) {
    return this.avisos.resumenDeCola(tenantId);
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
