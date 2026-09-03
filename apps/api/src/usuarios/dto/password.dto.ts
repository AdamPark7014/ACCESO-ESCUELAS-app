import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Cambio propio: exige la actual. */
export class CambiarPasswordDto {
  @ApiProperty()
  @IsString()
  passwordActual!: string;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  passwordNueva!: string;
}

/** Reset por un ADMIN: no la exige. */
export class RestablecerPasswordDto {
  @ApiProperty({ minLength: 10 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  passwordNueva!: string;
}
