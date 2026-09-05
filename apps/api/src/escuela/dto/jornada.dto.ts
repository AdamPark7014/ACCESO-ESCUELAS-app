import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

/** «07:30». Se exige el cero de la izquierda para que ordene como texto. */
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cuerpo de PATCH /tenants/:id/jornada/:nivel. Todo opcional: se cambia la
 * hora límite sin tener que repetir la de apertura. La coherencia de la
 * ventana la revisa `JornadaService`, que se prueba sin Nest.
 */
export class ActualizarJornadaDto {
  @ApiPropertyOptional({ example: '07:30', description: 'Hora local del plantel' })
  @IsOptional()
  @IsString()
  @Matches(HHMM, { message: 'entradaDesde va como HH:MM en 24 h, «07:30».' })
  entradaDesde?: string;

  @ApiPropertyOptional({ example: '08:00', description: 'A partir de aquí, RETARDO' })
  @IsOptional()
  @IsString()
  @Matches(HHMM, { message: 'entradaHasta va como HH:MM en 24 h, «08:00».' })
  entradaHasta?: string;

  @ApiPropertyOptional({
    example: 0,
    description:
      'Anti-passback lógico en minutos. 0 lo apaga. Es respaldo del que ya ' +
      'hace el torniquete, para no contar dos veces el mismo paso.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  antiPassbackMin?: number;
}

/** Cuerpo de POST /tenants/:id/jornada/reclasificar. */
export class ReclasificarDto {
  @ApiProperty({ example: '2026-09-01', description: 'Calendario del plantel' })
  @IsString()
  @Matches(FECHA, { message: 'desde va como YYYY-MM-DD.' })
  desde!: string;

  @ApiProperty({ example: '2026-09-05', description: 'Inclusivo' })
  @IsString()
  @Matches(FECHA, { message: 'hasta va como YYYY-MM-DD.' })
  hasta!: string;

  @ApiPropertyOptional({
    default: true,
    description:
      'Por omisión solo toca los marcajes sin clasificar. En false pisa ' +
      'veredictos ya emitidos con la jornada de HOY: hay que pedirlo.',
  })
  @IsOptional()
  @IsBoolean()
  soloSinClasificar?: boolean;

  @ApiPropertyOptional({ default: 5000, maximum: 50000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50_000)
  limite?: number;
}

/** Cuerpo de POST /tenants/:id/jornada/reclasificar/deshacer. */
export class DeshacerReclasificacionDto {
  @ApiProperty({ example: '2026-09-01' })
  @IsString()
  @Matches(FECHA, { message: 'desde va como YYYY-MM-DD.' })
  desde!: string;

  @ApiProperty({ example: '2026-09-05' })
  @IsString()
  @Matches(FECHA, { message: 'hasta va como YYYY-MM-DD.' })
  hasta!: string;
}
