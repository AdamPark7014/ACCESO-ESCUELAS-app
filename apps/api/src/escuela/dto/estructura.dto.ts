import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CALENDARIOS, NIVELES_ESCOLARES, type Calendario, type NivelEscolar } from '@escuela/dominio';

/**
 * Aquí solo se comprueban forma y tamaño. Lo que significa (grado dentro del nivel, letra, cupo, fechas,
 * traslape) lo decide `@escuela/dominio/estructura`, que se prueba sin Nest y es lo mismo que enseña la web.
 */
export class CrearCicloDto {
  @ApiProperty({ example: '2026-2027' })
  @IsString()
  @MaxLength(80)
  nombre!: string;

  @ApiProperty({ example: '2026-08-24', description: 'YYYY-MM-DD' })
  @IsString()
  @MaxLength(30)
  inicia!: string;

  @ApiProperty({ example: '2027-07-16', description: 'YYYY-MM-DD' })
  @IsString()
  @MaxLength(30)
  termina!: string;

  @ApiPropertyOptional({ enum: CALENDARIOS, description: 'Calendario del ciclo; sin él, el escolar (SEP).' })
  @IsOptional()
  @IsIn(CALENDARIOS)
  calendario?: Calendario;
}

export class EditarCicloDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  nombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  inicia?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  termina?: string;
}

export class CrearGrupoDto {
  @ApiProperty()
  @IsString()
  cicloId!: string;

  @ApiProperty({ enum: NIVELES_ESCOLARES })
  @IsIn([...NIVELES_ESCOLARES])
  nivel!: NivelEscolar;

  @ApiProperty({ example: 1 })
  @IsInt()
  grado!: number;

  @ApiPropertyOptional({ example: 'A', nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(4)
  letra?: string | null;

  @ApiPropertyOptional({ description: 'Solo universidad: la carrera del grupo.', nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  programaId?: string | null;

  @ApiPropertyOptional({ example: 30, nullable: true, description: 'Máximo de alumnos activos; null = sin tope.' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  cupo?: number | null;
}

export class EditarGrupoDto {
  @ApiPropertyOptional({ enum: NIVELES_ESCOLARES })
  @IsOptional()
  @IsIn([...NIVELES_ESCOLARES])
  nivel?: NivelEscolar;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  grado?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(4)
  letra?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  programaId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  cupo?: number | null;
}
