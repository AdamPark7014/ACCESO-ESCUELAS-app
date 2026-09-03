import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'DIRECTOR',
  'DOCENTE',
  'TUTOR',
  'OPERADOR',
  'RECEPCION',
] as const;

export class CrearUsuarioDto {
  @ApiProperty({ example: 'cajero@cliente.mx' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Marisol Aguilar' })
  @IsString()
  @MaxLength(120)
  nombre!: string;

  @ApiProperty({ minLength: 10, description: 'Mínimo 10 caracteres' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ enum: ROLES, default: 'OPERADOR' })
  @IsOptional()
  @IsEnum(ROLES)
  rol?: (typeof ROLES)[number];
}
