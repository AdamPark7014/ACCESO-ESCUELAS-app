import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { MENSAJE_CURP_INVALIDA, curpValida, normalizarCurp } from '../dominio/curp';
import { NIVELES, type Nivel } from './padron.dto';

/** B-17 — la CURP con el formato oficial y su dígito verificador; vacía o nula la deja sin CURP. */
@ValidatorConstraint({ name: 'curpOficial', async: false })
class CurpOficial implements ValidatorConstraintInterface {
  validate(valor: unknown): boolean {
    return typeof valor === 'string' && curpValida(valor);
  }
  defaultMessage(): string {
    return MENSAJE_CURP_INVALIDA;
  }
}

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const aBooleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class CrearAlumnoDto {
  @ApiProperty({ example: 'Luis Ángel Rodríguez Reyes' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(160)
  nombre!: string;

  @ApiProperty({ description: 'Identificador de la persona en Hik-Connect' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(80)
  hctPersonId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(60)
  familiaId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  grupoId?: string;

  @ApiProperty({ enum: NIVELES })
  @IsEnum(NIVELES)
  nivel!: Nivel;

  @ApiPropertyOptional({ description: 'QR o tarjeta: la terminal facial no cubre ~1.15 m' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  credencialAlterna?: boolean;
}

/**
 * Corrección de un alta de alumno. Todo opcional.
 *
 * `familiaId` se puede cambiar —un niño mal asignado es de los errores más
 * comunes— pero el servicio lo bloquea si al alumno le quedan tutores de la
 * familia vieja: mover la ficha sin cortar los vínculos deja a unos adultos
 * viendo las entradas y salidas de un menor que ya no es suyo. Primero se
 * desvincula, después se mueve.
 *
 * `nombre` vive en `Persona`, no en `Alumno`; el servicio lo escribe donde va.
 */
export class ActualizarAlumnoDto {
  @ApiPropertyOptional({ description: 'Se escribe en la Persona ligada al alumno' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(160)
  nombre?: string;

  @ApiPropertyOptional({ nullable: true, description: 'null lo deja sin grupo' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  grupoId?: string | null;

  @ApiPropertyOptional({ enum: NIVELES })
  @IsOptional()
  @IsEnum(NIVELES)
  nivel?: Nivel;

  @ApiPropertyOptional({ description: 'Cambiar de familia exige que no queden tutores de la vieja' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  familiaId?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Dato personal del menor: no se busca ni se exporta' })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalizarCurp(value) : value))
  @MaxLength(18)
  // Vacía (`''`) o nula limpia el campo; cualquier otra cosa tiene que ser una CURP de verdad.
  @ValidateIf((o: { curp?: string | null }) => typeof o.curp === 'string' && o.curp !== '')
  @Validate(CurpOficial)
  curp?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  credencialAlterna?: boolean;

  @ApiPropertyOptional({ description: 'Baja lógica: false lo saca de las listas sin borrar su historia' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  activo?: boolean;
}
