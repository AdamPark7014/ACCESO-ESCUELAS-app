import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { HctService } from '../services/hct.service';

@ApiTags('video')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'OPERADOR')
@Controller('video')
export class VideoController {
  constructor(private readonly hct: HctService) {}

  @Get('token')
  @ApiOperation({
    summary: 'Token de streaming para EZUIKit en el navegador (el front nunca ve el SK)',
  })
  token() {
    return this.hct.api.tokenDeStreaming();
  }

  @Get('en-vivo')
  @ApiOperation({
    summary: 'URL de reproducción. HLS por defecto; EZOPEN (1) exige el JS SDK.',
  })
  enVivo(
    @Query('resourceId') resourceId: string,
    @Query('deviceSerial') deviceSerial: string,
    @Query('protocolo') protocolo?: string,
  ) {
    return this.hct.api.urlEnVivo({
      resourceId,
      deviceSerial,
      protocol: (Number(protocolo) || 2) as 1 | 2 | 3,
    });
  }
}
