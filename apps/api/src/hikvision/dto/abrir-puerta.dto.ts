import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsString } from 'class-validator';

export class AbrirPuertaDto {
  @ApiProperty({
    description: 'IDs locales de puerta. Se traducen a hctResourceId antes de mandar.',
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  puertaIds!: string[];
}
