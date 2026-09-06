import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

// S3-ACADEMICO
export const PAPELES_DOCENTE = ['TITULAR', 'AUXILIAR', 'SUPLENTE'] as const;
export type PapelDocenteDto = (typeof PAPELES_DOCENTE)[number];

export class AsignarDocenteDto {
  @ApiProperty({ example: 'sd-doc-000' })
  @IsString()
  @MaxLength(40)
  usuarioId!: string;

  @ApiPropertyOptional({ enum: PAPELES_DOCENTE, default: 'TITULAR' })
  @IsOptional()
  @IsEnum(PAPELES_DOCENTE)
  papel?: PapelDocenteDto;

  @ApiPropertyOptional({ description: 'Desde cuándo lo da. Por omisión, ahora.' })
  @IsOptional()
  @IsDateString()
  desde?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Cuándo deja de darlo. Es exclusivo: ese día ya no ve el curso. null = sigue dándolo.',
  })
  @IsOptional()
  @IsDateString()
  hasta?: string | null;
}

export class ActualizarAsignacionDto {
  @ApiPropertyOptional({ enum: PAPELES_DOCENTE })
  @IsOptional()
  @IsEnum(PAPELES_DOCENTE)
  papel?: PapelDocenteDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  desde?: string;

  @ApiPropertyOptional({ nullable: true, description: 'null lo deja vigente otra vez.' })
  @IsOptional()
  @IsDateString()
  hasta?: string | null;
}

export class TerminarAsignacionDto {
  @ApiPropertyOptional({
    description: 'Fecha en que deja de ver el curso. Por omisión, ahora mismo.',
  })
  @IsOptional()
  @IsDateString()
  hasta?: string;
}
