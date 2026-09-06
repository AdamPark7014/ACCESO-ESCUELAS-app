import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// S3-ACADEMICO
const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

export class CrearPeriodoDto {
  /**
   * Es la clave con la que se captura, no una etiqueta: `Calificacion.periodo`
   * y `Boleta.periodo` guardan exactamente esta cadena. Ver `dominio/boleta.ts`.
   */
  @ApiProperty({ example: '2026-T1', description: 'Clave del periodo. Es la cadena que se guarda en Calificacion.periodo.' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(40)
  nombre!: string;

  @ApiProperty({ example: 1, description: 'Orden dentro del ciclo. Único por ciclo.' })
  @IsInt()
  @Min(1)
  @Max(20)
  orden!: number;

  @ApiProperty({ example: '2026-08-17T00:00:00.000Z' })
  @IsDateString()
  inicia!: string;

  @ApiProperty({ example: '2026-11-30T00:00:00.000Z' })
  @IsDateString()
  termina!: string;

  @ApiPropertyOptional({
    example: 0.333,
    description: 'De 0 a 1. Los de un ciclo deben sumar 1; el servidor avisa pero no lo impide aquí.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  peso?: number;
}

export class ActualizarPeriodoDto {
  @ApiPropertyOptional({ example: '2026-T1' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(40)
  nombre?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  orden?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  inicia?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  termina?: string;

  @ApiPropertyOptional({ example: 0.4 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  peso?: number;
}

export class ReabrirPeriodoDto {
  /**
   * Obligatorio. La bitácora ya guarda quién y cuándo; sin el porqué la
   * entrada no sirve para auditar nada.
   */
  @ApiProperty({ example: 'Faltó capturar Química de 4o B; lo pidió la coordinadora.' })
  @IsString()
  @Transform(recortar)
  @MinLength(10)
  @MaxLength(500)
  motivo!: string;
}

export class CerrarPeriodoDto {
  @ApiPropertyOptional({ example: 'Cierre normal de trimestre.' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MaxLength(500)
  motivo?: string;
}

export class MigrarPeriodosDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Reparte el peso a partes iguales entre los periodos que salgan. Por omisión quedan en 0: nadie ha dicho todavía cuánto vale cada trimestre.',
  })
  @IsOptional()
  @IsBoolean()
  pesoEquitativo?: boolean;
}
