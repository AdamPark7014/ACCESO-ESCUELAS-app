import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CrearVisitaDto {
  @ApiProperty({ example: 'Ana Ruiz' })
  @IsString()
  @MaxLength(120)
  nombre!: string;

  @ApiPropertyOptional({ example: '+52 222 123 4567' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({
    description: 'ISO 8601 CON offset local. Mandar Z a secas rompe HCT.',
    example: '2026-08-20T10:00:00-06:00',
  })
  @IsISO8601()
  desde!: string;

  @ApiProperty({ example: '2026-08-20T18:00:00-06:00' })
  @IsISO8601()
  hasta!: string;

  @ApiProperty({
    description: 'Niveles de acceso de HCT: definen por qué puertas sirve el QR.',
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  accessLevelIds!: string[];

  @ApiPropertyOptional({ description: 'Aperturas permitidas por puerta (1-200)', default: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  aperturas?: number;

  @ApiPropertyOptional({ description: 'Persona que invita' })
  @IsOptional()
  @IsString()
  anfitrionId?: string;
}
