import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { VisitasService } from '../services/visitas.service';
import { CrearVisitaDto } from '../dto/crear-visita.dto';

@ApiTags('visitas')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'OPERADOR', 'RECEPCION')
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

  @Auditar('visitas.cancelar')
  @Delete(':id')
  @ApiOperation({ summary: 'Cancela la visita y revoca el pase en HCT' })
  cancelar(@Param('tenantId') tenantId: string, @Param('id') id: string) {
    return this.visitas.cancelar(tenantId, id);
  }
}
