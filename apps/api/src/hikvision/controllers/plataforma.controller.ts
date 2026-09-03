import { Controller, Get, Post, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { HctService } from '../services/hct.service';
import { SincronizacionService } from '../services/sincronizacion.service';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('plataforma')
@ApiBearerAuth('jwt')
@Controller('plataforma')
export class PlataformaController {
  constructor(
    private readonly hct: HctService,
    private readonly sync: SincronizacionService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('conexion')
  @ApiOperation({ summary: 'Autentica contra HCT y devuelve el areaDomain asignado' })
  conexion() {
    return this.hct.diagnostico();
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Get('paquete')
  @ApiOperation({ summary: 'Cuotas de licencia contratadas vs consumidas' })
  paquete() {
    return this.hct.api.paqueteDeServicio();
  }

  @Get('sitios')
  @ApiOperation({ summary: 'Inventario local de sitios y puertas (no pega a Hikvision)' })
  sitios() {
    return this.prisma.sitio.findMany({
      include: { puertas: true },
      orderBy: { nombre: 'asc' },
    });
  }

  // El TenantGuard global compara este :tenantId contra el del token.
  @Auditar('plataforma.sincronizar')
  @Roles('ADMIN', 'DIRECTOR')
  @Post('sitios/:tenantId/sincronizar')
  @ApiOperation({ summary: 'Trae áreas y puertas de HCT y las espeja en la BD' })
  sincronizar(@Param('tenantId') tenantId: string) {
    return this.sync.sincronizarTenant(tenantId);
  }
}
