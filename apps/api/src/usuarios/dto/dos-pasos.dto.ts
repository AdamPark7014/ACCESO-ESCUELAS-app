import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

/** Quitar la verificación en dos pasos de otra cuenta: el porqué es obligatorio y queda en la bitácora. */
export class RestablecerDosPasosDto {
  @ApiProperty({ minLength: 10, maxLength: 300, example: 'Perdió su teléfono y pidió entrar de nuevo.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'El motivo debe decir qué pasó (al menos 10 caracteres).' })
  @MaxLength(300)
  motivo!: string;
}
