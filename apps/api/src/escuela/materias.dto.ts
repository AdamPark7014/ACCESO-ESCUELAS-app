import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NIVELES, type Nivel } from './dto/padron.dto';

// S3-ACADEMICO
const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

export class CrearMateriaDto {
  @ApiProperty({ example: 'Matemáticas' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(120)
  nombre!: string;

  @ApiPropertyOptional({ example: 'MAT', description: 'La clave del colegio en sus papeles.' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MaxLength(40)
  clave?: string;

  @ApiPropertyOptional({ enum: NIVELES, description: 'Solo si la materia existe en un nivel.' })
  @IsOptional()
  @IsEnum(NIVELES)
  nivel?: Nivel;
}

export class ActualizarMateriaDto {
  @ApiPropertyOptional({ example: 'Matemáticas' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(120)
  nombre?: string;

  @ApiPropertyOptional({ example: 'MAT' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MaxLength(40)
  clave?: string;

  @ApiPropertyOptional({ enum: NIVELES })
  @IsOptional()
  @IsEnum(NIVELES)
  nivel?: Nivel;

  @ApiPropertyOptional({ description: 'Dar de baja del catálogo sin borrarla.' })
  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}

export class EnlazarCursoMateriaDto {
  @ApiPropertyOptional({ nullable: true, description: 'null desenlaza el curso de su materia.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  materiaId?: string | null;
}
