import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const SENTIDOS_CONFIGURABLES = ['ENTRADA', 'SALIDA'] as const;

export class ActualizarSentidoPuertaDto {
  @ApiProperty({ enum: SENTIDOS_CONFIGURABLES })
  @IsIn(SENTIDOS_CONFIGURABLES)
  sentido!: (typeof SENTIDOS_CONFIGURABLES)[number];
}
