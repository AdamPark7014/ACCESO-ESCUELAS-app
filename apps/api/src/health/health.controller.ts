import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HctService } from '../hikvision/services/hct.service';
import { Publico } from '../auth/decoradores/publico.decorator';

@ApiTags('salud')
@Controller('health')
export class HealthController {
  constructor(private readonly hct: HctService) {}

  /** Prueba de vida barata: no toca Hikvision, solo dice si hay credenciales. */
  @Publico()
  @Get()
  estado() {
    return { ok: true, hikvisionConfigurado: this.hct.configurado };
  }
}
