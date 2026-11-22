import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsOptional, IsString, Matches } from 'class-validator';

export class ReintentarVisitaDto {
  @ApiProperty({ description: 'Niveles de acceso de HCT (no se guardan en la visita).', type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  accessLevelIds!: string[];

  @ApiPropertyOptional({ description: 'Offset local de quien opera, p. ej. -06:00', example: '-06:00' })
  @IsOptional()
  @Matches(/^[+-]\d{2}:?\d{2}$/)
  zona?: string;
}
