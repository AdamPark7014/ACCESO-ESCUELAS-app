import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { VisitasService } from '../services/visitas.service';
import { CrearVisitaDto } from '../dto/crear-visita.dto';
import { ReintentarVisitaDto } from '../dto/reintentar-visita.dto';
import { Ambito } from '../../auth/decoradores/ambito.decorator';

@ApiTags('visitas')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'OPERADOR', 'RECEPCION')
@Ambito('visitas')
@Controller('tenants/:tenantId/visitas')
export class VisitasController {
  constructor(private readonly visitas: VisitasService) {}

  @Auditar('visitas.crear')
  @Post()
  @ApiOperation({ summary: 'Crea la visita y le pide a HCT el QR + PIN de respaldo' })
  crear(@Param('tenantId') tenantId: string, @Body() dto: CrearVisitaDto) {
    return this.visitas.crear(tenantId, dto);
  }

  @Get()
  listar(@Param('tenantId') tenantId: string) {
    return this.visitas.listar(tenantId);
  }

  @Auditar('visitas.consumir')
  @Post(':id/consumir')
  @ApiOperation({ summary: 'Marca la visita como usada (ya salió) y revoca el pase en HCT' })
  consumir(@Param('tenantId') tenantId: string, @Param('id') id: string) {
    return this.visitas.consumir(tenantId, id);
  }

  @Auditar('visitas.reintentar')
  @Post(':id/reintentar')
  @ApiOperation({ summary: 'Vuelve a pedir el QR a HCT para una visita que se quedó sin código' })
  reintentar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: ReintentarVisitaDto,
  ) {
    return this.visitas.reintentar(tenantId, id, dto.accessLevelIds, dto.zona);
  }

  @Auditar('visitas.cancelar')
  @Delete(':id')
  @ApiOperation({ summary: 'Cancela la visita y revoca el pase en HCT' })
  cancelar(@Param('tenantId') tenantId: string, @Param('id') id: string) {
    return this.visitas.cancelar(tenantId, id);
  }
}
