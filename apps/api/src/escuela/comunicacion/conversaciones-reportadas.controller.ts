import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../../auth/decoradores/ambito.decorator';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import { SinSoporteGuard } from '../../auth/guards/sin-soporte.guard';
import type { UsuarioActual } from '../../auth/tipos';
import { CerrarReporteDto, ListarReportadasDto } from './dto';
import { RevisionConversacionesService } from './revision-conversaciones.service';

/**
 * Conversaciones reportadas: lo único que la dirección puede abrir de los mensajes directos (decisión de Adam por
 * tarjeta, 05-12-2026 19:59 UTC). Dirección con su nivel o carrera, rectoría y, desde el 06-12-2026 (decisión de
 * Adam), administración, que ve todo el plantel. Cada apertura deja una fila de
 * `RevisionConversacion` y dos entradas de bitácora: `conversaciones.revisar` (el interceptor; queda también si falla)
 * y `conversaciones.revision` (el servicio, con el id de la conversación y cuántos mensajes se vieron).
 */
@ApiTags('conversaciones')
@ApiBearerAuth('jwt')
@UseGuards(SinSoporteGuard)
@Controller('tenants/:tenantId/conversaciones-reportadas')
export class ConversacionesReportadasController {
  constructor(private readonly revision: RevisionConversacionesService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeRevisarConversacionReportada)
  @Get()
  @ApiOperation({ summary: 'Los reportes de conversaciones dentro de mi alcance (no trae ningún mensaje)' })
  lista(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual, @Query() q: ListarReportadasDto) {
    return this.revision.lista(tenantId, quien, { estado: q.estado, pagina: q.pagina });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeRevisarConversacionReportada)
  @Auditar('conversaciones.revisar')
  @Post(':id/revisar')
  @ApiOperation({ summary: 'Abre la conversación de un reporte abierto (todos los mensajes) y deja la huella de quién la leyó' })
  revisar(@Param('tenantId') tenantId: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.revision.revisar(tenantId, quien, id);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeRevisarConversacionReportada)
  @Auditar('conversaciones.cerrar')
  @Post(':id/cerrar')
  @ApiOperation({ summary: 'Cierra el reporte: ya se atendió y la conversación deja de abrirse' })
  cerrar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: CerrarReporteDto,
  ) {
    return this.revision.cerrar(tenantId, quien, id, body);
  }
}
