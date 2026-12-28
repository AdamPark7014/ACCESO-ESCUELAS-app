import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Lo que dan Firebase (id de instalación) y Apple (hexadecimal): letras, números y pocos signos. */
const FORMA_DEL_TOKEN = /^[A-Za-z0-9_:.-]{16,512}$/;

export class RetirarDispositivoDto {
  @ApiProperty({ description: 'El id que dio Firebase (Android) o Apple (iPhone) a esta instalación.' })
  @IsString()
  @Matches(FORMA_DEL_TOKEN, { message: 'El identificador del teléfono no es válido.' })
  token!: string;
}

export class RegistrarDispositivoDto extends RetirarDispositivoDto {
  @ApiProperty({ enum: ['ANDROID', 'IOS'] })
  @IsIn(['ANDROID', 'IOS'])
  plataforma!: 'ANDROID' | 'IOS';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  modelo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}
