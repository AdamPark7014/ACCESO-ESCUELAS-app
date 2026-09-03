import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@acceso-escuelas.mx' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'CambiaEstaPassword.2026' })
  @IsString()
  @MinLength(8)
  password!: string;
}
