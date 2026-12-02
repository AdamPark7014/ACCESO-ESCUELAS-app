import { Controller, ForbiddenException, Get, NotFoundException, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { HctService } from '../services/hct.service';
import { Ambito } from '../../auth/decoradores/ambito.decorator';

@ApiTags('video')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'OPERADOR', 'SUPER_ADMIN')
@Ambito('acceso')
@Controller('video')
export class VideoController {
  constructor(
    private readonly hct: HctService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('token')
  @ApiOperation({
    summary: 'Token de streaming para EZUIKit en el navegador (el front nunca ve el SK)',
  })
  token(@Usuario() quien: UsuarioActual) {
    // El token de EZUIKit es de la cuenta HCT entera. Solo ops o staff con
    // tenant propio (piloto = un colegio por cuenta) lo pide.
    if (quien.rol !== 'SUPER_ADMIN' && !quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para pedir token de video');
    }
    return this.hct.api.tokenDeStreaming();
  }

  @Get('en-vivo')
  @ApiOperation({
    summary: 'URL de reproducción. HLS por defecto; EZOPEN (1) exige el JS SDK.',
  })
  async enVivo(
    @Usuario() quien: UsuarioActual,
    @Query('resourceId') resourceId: string,
    @Query('deviceSerial') deviceSerial: string,
    @Query('protocolo') protocolo?: string,
  ) {
    await this.exigirRecursoDelTenant(quien, resourceId, deviceSerial);
    return this.hct.api.urlEnVivo({
      resourceId,
      deviceSerial,
      protocol: (Number(protocolo) || 2) as 1 | 2 | 3,
    });
  }

  /**
   * Solo se puede pedir stream de un dispositivo que el inventario local
   * asocia al tenant del actor. Sin esto, un ADMIN con IDs de otro colegio
   * (misma cuenta HCT) veía cámaras ajenas.
   */
  private async exigirRecursoDelTenant(
    quien: UsuarioActual,
    resourceId: string,
    deviceSerial: string,
  ) {
    if (quien.rol === 'SUPER_ADMIN') return;
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para ver video');
    }
    const puerta = await this.prisma.puerta.findFirst({
      where: {
        sitio: { tenantId: quien.tenantId },
        OR: [
          ...(resourceId ? [{ hctResourceId: resourceId }] : []),
          ...(deviceSerial ? [{ deviceSerial }] : []),
        ],
      },
      select: { id: true },
    });
    if (!puerta) {
      throw new NotFoundException('Ese recurso no está en el inventario de tu plantel');
    }
  }
}
