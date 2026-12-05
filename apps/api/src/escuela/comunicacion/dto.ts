import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import {
  ESTADOS_ACUSE,
  ESTADOS_REPORTE_CONVERSACION,
  LIMITES_COMUNICADO,
  LIMITES_MENSAJE,
  LIMITES_REPORTE,
} from '@escuela/dominio';

/**
 * Los DTO solo cuidan la forma y el tope de tamaño (el ValidationPipe es `forbidNonWhitelisted`). Lo vacío o de
 * puros espacios, y lo que depende de la base, lo dice el servicio en español.
 */

/** `?pagina=` de las listas. Primera página por omisión. */
export class PaginaDto {
  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La página es un número.' })
  @Min(1, { message: 'La página empieza en 1.' })
  @Max(10_000)
  pagina?: number;
}

/** POST comunicados (multipart: los archivos van aparte, en `archivos`). */
export class CrearComunicadoDto {
  @ApiProperty({ maxLength: LIMITES_COMUNICADO.titulo })
  @IsString({ message: 'Escribe el título del comunicado.' })
  @MaxLength(LIMITES_COMUNICADO.titulo, {
    message: `El título admite hasta ${LIMITES_COMUNICADO.titulo} caracteres.`,
  })
  titulo!: string;

  @ApiProperty({ maxLength: LIMITES_COMUNICADO.cuerpo })
  @IsString({ message: 'Escribe el comunicado.' })
  @MaxLength(LIMITES_COMUNICADO.cuerpo, {
    message: `El comunicado admite hasta ${LIMITES_COMUNICADO.cuerpo} caracteres.`,
  })
  cuerpo!: string;

  @ApiPropertyOptional({ description: 'true si pide «Enterado» (la familia confirma que lo leyó).' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  pideConfirmacion?: boolean;

  @ApiProperty({
    description: 'JSON: [{ tipo, nivel?, programaId?, grupoId?, cursoId? }]. Hasta 20 destinos distintos.',
    example: '[{"tipo":"GRUPO","grupoId":"clx…"}]',
  })
  @IsString({ message: 'Elige a quién va el comunicado.' })
  @MaxLength(20_000)
  destinos!: string;
}

/** GET comunicados/enviados/:id */
export class AcusesDto extends PaginaDto {
  @ApiPropertyOptional({ enum: ESTADOS_ACUSE })
  @IsOptional()
  @IsIn([...ESTADOS_ACUSE], { message: 'El estado es SIN_LEER, LEIDO o ENTERADO.' })
  estado?: (typeof ESTADOS_ACUSE)[number];
}

/** POST conversaciones */
export class IniciarConversacionDto {
  @ApiProperty({ description: 'El tutor (si escribe un maestro) o el maestro (si escribe una familia).' })
  @IsString()
  @MaxLength(64)
  contraparteId!: string;

  @ApiProperty({ maxLength: LIMITES_MENSAJE.cuerpo })
  @IsString({ message: 'Escribe el mensaje.' })
  @MaxLength(LIMITES_MENSAJE.cuerpo, {
    message: `Un mensaje admite hasta ${LIMITES_MENSAJE.cuerpo} caracteres.`,
  })
  cuerpo!: string;

  @ApiPropertyOptional({ description: 'Lo pone la app al redactar: un doble toque o un reintento no lo duplican.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clienteId?: string;
}

/** POST conversaciones/:id/mensajes */
export class EnviarMensajeDto {
  @ApiProperty({ maxLength: LIMITES_MENSAJE.cuerpo })
  @IsString({ message: 'Escribe el mensaje.' })
  @MaxLength(LIMITES_MENSAJE.cuerpo, {
    message: `Un mensaje admite hasta ${LIMITES_MENSAJE.cuerpo} caracteres.`,
  })
  cuerpo!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clienteId?: string;
}

/** GET conversaciones/:id */
export class AbrirConversacionDto {
  @ApiPropertyOptional({ description: 'Id del mensaje más antiguo que ya tienes: trae los anteriores.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  antes?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: LIMITES_MENSAJE.pagina })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITES_MENSAJE.pagina)
  limite?: number;
}

/** POST conversaciones/:id/reportar */
export class ReportarConversacionDto {
  @ApiProperty({ maxLength: LIMITES_REPORTE.descripcion })
  @IsString({ message: 'Cuéntale a la dirección qué pasó.' })
  @MaxLength(LIMITES_REPORTE.descripcion, {
    message: `El reporte admite hasta ${LIMITES_REPORTE.descripcion} caracteres.`,
  })
  descripcion!: string;
}

/** GET conversaciones-reportadas */
export class ListarReportadasDto extends PaginaDto {
  @ApiPropertyOptional({ enum: ESTADOS_REPORTE_CONVERSACION })
  @IsOptional()
  @IsIn([...ESTADOS_REPORTE_CONVERSACION], { message: 'El estado es ABIERTO o ATENDIDO.' })
  estado?: (typeof ESTADOS_REPORTE_CONVERSACION)[number];
}

/** POST conversaciones-reportadas/:id/cerrar */
export class CerrarReporteDto {
  @ApiPropertyOptional({ maxLength: LIMITES_REPORTE.descripcion })
  @IsOptional()
  @IsString()
  @MaxLength(LIMITES_REPORTE.descripcion, {
    message: `La resolución admite hasta ${LIMITES_REPORTE.descripcion} caracteres.`,
  })
  descripcion?: string;
}
