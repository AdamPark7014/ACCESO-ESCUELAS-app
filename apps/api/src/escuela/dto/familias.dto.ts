import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * El piso de la contraseña es el mismo en todo el sistema.
 *
 * `CrearUsuarioDto` y `RestablecerPasswordDto` ya exigían diez caracteres, y
 * la web lo dice en los dos formularios (`MINIMO_PASSWORD = 10`). El alta de
 * tutor era el único hueco: el servidor aceptaba «1» y solo el navegador lo
 * impedía, que es lo mismo que no impedirlo.
 */
export const MINIMO_PASSWORD = 10;

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** El campo se llama `password` a propósito: `auditoria/redact.ts` lo oculta por nombre. */
class ConPasswordTemporal {
  @ApiProperty({
    minLength: MINIMO_PASSWORD,
    description:
      'Contraseña temporal. Se entrega en mano; el tutor la cambia al entrar. Nunca se devuelve.',
  })
  @IsString()
  @MinLength(MINIMO_PASSWORD)
  @MaxLength(128)
  password!: string;
}

export class CrearFamiliaDto {
  @ApiProperty({ example: 'Familia Rodríguez Reyes' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(160)
  nombre!: string;
}

export class ActualizarFamiliaDto {
  @ApiPropertyOptional({ example: 'Familia Rodríguez Reyes' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(160)
  nombre?: string;
}

export class CrearTutorDto extends ConPasswordTemporal {
  @ApiProperty({ example: 'Ana López Reyes' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(120)
  nombre!: string;

  @ApiProperty({ example: 'ana.lopez@correo.mx' })
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @ApiPropertyOptional({ example: '2223334455' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MaxLength(40)
  telefono?: string;
}

/**
 * Corrección del expediente del adulto. Todo opcional: se manda lo que cambia.
 *
 * `email` es el caso delicado y está documentado en `FamiliasService`: si el
 * tutor ya tiene cuenta, cambiar el correo aquí **cambia también con qué
 * correo entra al portal**, en la misma transacción. La alternativa —dejar la
 * cuenta con el correo viejo— produce un expediente que dice una cosa y un
 * inicio de sesión que exige otra, y nadie en la escuela sabría cuál vale.
 */
export class ActualizarTutorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(120)
  nombre?: string;

  @ApiPropertyOptional({ description: 'Si el tutor ya tiene cuenta, también cambia su inicio de sesión' })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Cadena vacía o null borra el teléfono' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MaxLength(40)
  telefono?: string | null;
}

/** Cuerpo de «dar acceso al portal» a un tutor que ya está en el padrón. */
export class AbrirAccesoPortalDto extends ConPasswordTemporal {}

export class VincularAlumnoDto {
  @ApiProperty()
  @IsString()
  @MaxLength(60)
  tutorId!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(60)
  alumnoId!: string;

  @ApiProperty({ example: 'Madre' })
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(60)
  parentesco!: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Quién puede autorizar el uso del rostro del menor. No es cosmético.',
  })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  puedeConsentir?: boolean;
}

/** Corrección del vínculo: parentesco mal escrito o quién puede consentir. */
export class ActualizarRelacionDto {
  @ApiPropertyOptional({ example: 'Abuela' })
  @IsOptional()
  @IsString()
  @Transform(recortar)
  @MinLength(1)
  @MaxLength(60)
  parentesco?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  puedeConsentir?: boolean;
}
