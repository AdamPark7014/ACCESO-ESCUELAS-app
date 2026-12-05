import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Roles que se crean desde Usuarios. ALUMNO no está a propósito: su cuenta se
 * abre desde la ficha del alumno (`POST /alumnos/:id/cuenta`), que exige el
 * consentimiento del tutor; por aquí se saltaría esa puerta.
 */
export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
  'PREFECTO',
  'ORIENTADOR',
  'CONTROL_ESCOLAR',
  'CAJA',
  'RECTOR',
  'DIRECTOR_ACADEMICO',
] as const;

export class CrearUsuarioDto {
  @ApiProperty({ example: 'cajero@cliente.mx' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Marisol Aguilar' })
  @IsString()
  @MaxLength(120)
  nombre!: string;

  @ApiPropertyOptional({
    minLength: 10,
    description:
      'Mínimo 10 caracteres. Sin ella la cuenta nace sin clave y sale una invitación por correo para que la persona elija la suya.',
  })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ enum: ROLES, default: 'OPERADOR' })
  @IsOptional()
  @IsEnum(ROLES)
  rol?: (typeof ROLES)[number];
}
