import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { MAX_BYTES_LOGO, MAX_NOMBRE_CORTO } from '../dominio/marca';

/**
 * Cuerpo de PATCH /tenants/:id/marca. Aquí solo se comprueban forma y tamaño;
 * el significado (hexadecimal válido, esquema del logo) lo decide
 * `dominio/marca.ts`, que se prueba sin Nest.
 *
 * `null` está permitido a propósito: es como se limpia un campo.
 */
export class ActualizarMarcaDto {
  @ApiPropertyOptional({ example: '#1B4D3E', nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(7)
  marcaColorPrimario?: string | null;

  @ApiPropertyOptional({
    description: 'URL https:// o data URI de imagen. No hay subida de archivos.',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(MAX_BYTES_LOGO)
  marcaLogoUrl?: string | null;

  @ApiPropertyOptional({ example: 'Xicoténcatl', nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(MAX_NOMBRE_CORTO)
  marcaNombreCorto?: string | null;
}
