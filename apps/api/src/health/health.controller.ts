import { Controller, ForbiddenException, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { HctService } from '../hikvision/services/hct.service';
import { Publico } from '../auth/decoradores/publico.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { advertenciasDoctor, contarEscuela } from './escuela-salud';

@ApiTags('salud')
@Controller('health')
export class HealthController {
  constructor(
    private readonly hct: HctService,
    private readonly prisma: PrismaService,
  ) {}

  /** Prueba de vida barata: no toca Hikvision, solo dice si hay credenciales. */
  @Publico()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get()
  estado() {
    return { ok: true, hikvisionConfigurado: this.hct.configurado };
  }

  /**
   * Recuentos operativos del tenant. No es el panel del maestro ni del tutor:
   * incluye menores sin consentimiento facial y cargos pendientes del plantel.
   */
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Get('escuela')
  async escuela(@Usuario() quien: UsuarioActual) {
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere un tenant para el recuento escolar');
    }
    const conteos = await contarEscuela(this.prisma, { tenantId: quien.tenantId });
    return {
      ok: true,
      tenantId: quien.tenantId,
      ...conteos,
      advertencias: advertenciasDoctor(process.env),
    };
  }
}
