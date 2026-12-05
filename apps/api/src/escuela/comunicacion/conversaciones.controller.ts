import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../../auth/decoradores/ambito.decorator';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import { SinSoporteGuard } from '../../auth/guards/sin-soporte.guard';
import type { UsuarioActual } from '../../auth/tipos';
import { ConversacionesService } from './conversaciones.service';
import { AbrirConversacionDto, EnviarMensajeDto, IniciarConversacionDto, PaginaDto, ReportarConversacionDto } from './dto';

/**
 * Mensajes directos entre un maestro y las familias de sus alumnos (decisión de Adam por tarjeta, 05-12-2026
 * 19:59 UTC). Un maestro (`puedeMensajearFamilias`) y una familia (`puedeMensajearDocentes`); nadie más. Cada quien
 * ve solo las conversaciones donde participa, y el soporte de la plataforma tampoco (`SinSoporteGuard`).
 *
 * El cuerpo de un mensaje no entra a la bitácora (`redact.ts`): la bitácora dice quién escribió y cuándo, no qué.
 */
@ApiTags('conversaciones')
@ApiBearerAuth('jwt')
@UseGuards(SinSoporteGuard)
@Roles('DOCENTE', 'TUTOR', 'SUPER_ADMIN')
@Ambito('comunicacion', 'familia')
@Controller('tenants/:tenantId/conversaciones')
export class ConversacionesController {
  constructor(private readonly conversaciones: ConversacionesService) {}

  @Get('contactos')
  @ApiOperation({ summary: 'A quién le puedo escribir: las familias de mis alumnos o los maestros de mis hijos' })
  contactos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.conversaciones.contactos(tenantId, quien);
  }

  @Get('resumen')
  @ApiOperation({ summary: 'Cuántos mensajes tengo sin leer (para la insignia del menú)' })
  resumen(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.conversaciones.resumen(tenantId, quien);
  }

  @Get()
  @ApiOperation({ summary: 'Mis conversaciones, la más reciente primero, con el último mensaje y los no leídos' })
  lista(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Query() q: PaginaDto) {
    return this.conversaciones.lista(tenantId, quien, q.pagina);
  }

  @Auditar('conversaciones.iniciar')
  @Post()
  @ApiOperation({ summary: 'Empieza una conversación (o reutiliza la que ya hay) con su primer mensaje' })
  iniciar(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Body() body: IniciarConversacionDto) {
    return this.conversaciones.iniciar(tenantId, quien, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Una conversación mía: los mensajes que veo (de más viejo a más nuevo) y si puedo escribir' })
  abrir(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Query() q: AbrirConversacionDto,
  ) {
    return this.conversaciones.abrir(tenantId, quien, id, q);
  }

  @Auditar('conversaciones.mensaje')
  @Post(':id/mensajes')
  @ApiOperation({ summary: 'Manda un mensaje (idempotente por clienteId)' })
  enviar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: EnviarMensajeDto,
  ) {
    return this.conversaciones.enviar(tenantId, quien, id, body);
  }

  @Auditar('conversaciones.leido')
  @Post(':id/leido')
  @ApiOperation({ summary: 'Marca como leídos los mensajes de la otra persona' })
  leido(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.conversaciones.marcarLeido(tenantId, quien, id);
  }

  @Auditar('conversaciones.ocultar')
  @Post(':id/ocultar')
  @ApiOperation({ summary: 'Oculta la conversación para mí (no se borra: la otra persona y la escuela la conservan)' })
  ocultar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.conversaciones.ocultar(tenantId, quien, id);
  }

  @Auditar('conversaciones.mensaje.ocultar')
  @Post(':id/mensajes/:mensajeId/ocultar')
  @ApiOperation({ summary: 'Oculta un mensaje para mí (no se borra)' })
  ocultarMensaje(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Param('mensajeId') mensajeId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.conversaciones.ocultarMensaje(tenantId, quien, id, mensajeId);
  }

  @Auditar('conversaciones.reportar')
  @Post(':id/reportar')
  @ApiOperation({ summary: '«Reportar»: lo único que permite a la dirección abrir esta conversación' })
  reportar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: ReportarConversacionDto,
  ) {
    return this.conversaciones.reportar(tenantId, quien, id, body);
  }
}
