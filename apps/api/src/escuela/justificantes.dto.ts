import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { CATEGORIAS_JUSTIFICANTE, NOTA_JUSTIFICANTE_MAX } from '@escuela/dominio';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Cuerpo de POST /tenants/:id/justificantes. */
export class RegistrarJustificanteDto {
  @ApiProperty({ description: 'Alumno al que cubre. Un tutor solo puede poner a sus hijos.' })
  @IsString()
  @MinLength(1)
  alumnoId!: string;

  @ApiProperty({ example: '2026-09-07', description: 'Primer día cubierto' })
  @IsString()
  @Matches(FECHA, { message: 'desde va como YYYY-MM-DD.' })
  desde!: string;

  @ApiProperty({ example: '2026-09-09', description: 'Último día cubierto, INCLUSIVE' })
  @IsString()
  @Matches(FECHA, { message: 'hasta va como YYYY-MM-DD.' })
  hasta!: string;

  @ApiProperty({
    enum: CATEGORIAS_JUSTIFICANTE,
    example: 'ENFERMEDAD',
    description:
      'Por qué faltó, en lista cerrada. Es lo que lee el expediente. Los clientes que aún mandan solo `motivo` ' +
      'siguen funcionando: su texto pasa a la nota reservada con la categoría OTRO.',
  })
  @IsOptional()
  @IsIn([...CATEGORIAS_JUSTIFICANTE], { message: 'El motivo es enfermedad, cita médica u otro motivo.' })
  categoria?: string;

  @ApiPropertyOptional({
    example: 'Viaje familiar',
    description:
      'Texto libre opcional (obligatorio con OTRO). Lo leen quien revisa el justificante y la familia; no entra en ' +
      'la bitácora ni en los avisos.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTA_JUSTIFICANTE_MAX)
  notaReservada?: string;

  @ApiPropertyOptional({
    deprecated: true,
    description: 'El campo de antes (texto libre). Solo se mira si no llega `categoria`.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(NOTA_JUSTIFICANTE_MAX)
  motivo?: string;

  @ApiPropertyOptional({
    description:
      'Tutor que avisó. Solo la ventanilla puede indicarlo; desde el portal ' +
      'se toma el del propio usuario.',
  })
  @IsOptional()
  @IsString()
  tutorId?: string;
}

/** Filtros de GET /tenants/:id/justificantes. */
/**
 * Aprobar liga la aprobación al comprobante que quien revisa tuvo en pantalla: si la familia lo cambió mientras tanto,
 * 409 y vuelve a abrirlo. `null` = «no vi ninguno»; sin el campo (clientes viejos) no se compara.
 */
export class AprobarJustificanteDto {
  @ApiPropertyOptional({ description: 'Versión del comprobante que se revisó (`comprobante.version`), o null si no había.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  comprobanteVersion?: string | null;
}

export class ListarJustificantesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  alumnoId?: string;

  @ApiPropertyOptional({ example: '2026-09-01', description: 'Inicio del rango de COBERTURA' })
  @IsOptional()
  @IsString()
  @Matches(FECHA, { message: 'desde va como YYYY-MM-DD.' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-09-30', description: 'Fin del rango de COBERTURA' })
  @IsOptional()
  @IsString()
  @Matches(FECHA, { message: 'hasta va como YYYY-MM-DD.' })
  hasta?: string;

  @ApiPropertyOptional({ description: 'Solo los que cubren hoy' })
  @IsOptional()
  // Llega por la query como texto: el pipe global no convierte implícitamente.
  @Transform(({ value }) => (typeof value === 'string' ? value === 'true' : value))
  @IsBoolean()
  vigentes?: boolean;

  @ApiPropertyOptional({
    enum: ['PENDIENTE', 'APROBADO', 'RECHAZADO'],
    description: 'Solo los que están en ese punto de la revisión (05-12-2026, e)',
  })
  @IsOptional()
  @IsIn(['PENDIENTE', 'APROBADO', 'RECHAZADO'], { message: 'El estado es PENDIENTE, APROBADO o RECHAZADO.' })
  estado?: string;
}
