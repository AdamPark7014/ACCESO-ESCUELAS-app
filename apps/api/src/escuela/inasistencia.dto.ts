import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { TOLERANCIA_MIN_POR_OMISION } from './dominio/inasistencia';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * El ValidationPipe global va con `transform: true` pero SIN conversión
 * implícita, así que un «?toleranciaMin=90» llega como texto y `@IsInt`
 * lo rechaza. Estos DTO viajan en la query, de modo que la conversión se
 * pide a mano.
 */
const aEntero = () => Type(() => Number);
const aLista = () =>
  Transform(({ value }) =>
    value === undefined ? undefined : Array.isArray(value) ? value : String(value).split(','),
  );
const aBooleano = () =>
  Transform(({ value }) => (typeof value === 'string' ? value === 'true' : value));

/**
 * Parámetros de la detección. Todo opcional: la llamada sin cuerpo evalúa hoy
 * con la tolerancia y los umbrales que el dominio justifica con datos.
 */
export class DetectarInasistenciaDto {
  @ApiPropertyOptional({ example: '2026-09-02', description: 'Calendario del plantel' })
  @IsOptional()
  @IsString()
  @Matches(FECHA, { message: 'fecha va como YYYY-MM-DD.' })
  fecha?: string;

  @ApiPropertyOptional({
    default: TOLERANCIA_MIN_POR_OMISION,
    description:
      'Minutos después del cierre de la jornada del NIVEL antes de declarar ' +
      'la ausencia. El valor de fábrica sale de medir 3,623 entradas reales.',
  })
  @IsOptional()
  @aEntero()
  @IsInt()
  @Min(0)
  @Max(720)
  toleranciaMin?: number;

  @ApiPropertyOptional({
    default: 40,
    description: 'Porcentaje de ausentes de un grupo por encima del cual no se avisa a nadie.',
  })
  @IsOptional()
  @aEntero()
  @IsInt()
  @Min(1)
  @Max(100)
  umbralGrupoPct?: number;

  @ApiPropertyOptional({
    default: 25,
    description: 'Lo mismo para el plantel completo.',
  })
  @IsOptional()
  @aEntero()
  @IsInt()
  @Min(1)
  @Max(100)
  umbralPlantelPct?: number;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Puertas que dirección declara fuera de servicio a sabiendas. Sin esta ' +
      'salida, un lector roto que nadie repara silencia el aviso para siempre.',
  })
  @IsOptional()
  @aLista()
  @IsArray()
  @IsString({ each: true })
  puertasIgnoradas?: string[];
}

/**
 * Query de GET /inasistencia/resumen: lo de la detección, más `mios` (A-21).
 * Aparte del DTO base para que `detectar` y `ejecutar` no lo acepten.
 */
export class ResumenInasistenciaQueryDto extends DetectarInasistenciaDto {
  @ApiPropertyOptional({
    description:
      'Solo DOCENTE: cuenta únicamente a los alumnos de los grupos donde da clase hoy, ' +
      'no también los de los grupos que ve por titular o coordinación.',
  })
  @IsOptional()
  @aBooleano()
  @IsBoolean()
  mios?: boolean;
}

/** Cuerpo de PUT /inasistencia/candados — lista persistida por plantel. */
export class CandadosInasistenciaDto {
  @ApiProperty({
    type: [String],
    description:
      'Puertas que dirección declara fuera de servicio a sabiendas. El cron y ' +
      'las corridas manuales las fusionan con las del DTO de una sola ejecución.',
  })
  @IsArray()
  @IsString({ each: true })
  puertasIgnoradas!: string[];
}

/** Cuerpo de POST /inasistencia/calendario/sembrar. */
export class SembrarCalendarioDto {
  @ApiPropertyOptional({
    default: true,
    description:
      'Incluye los periodos vacacionales ESTIMADOS. En false solo se siembra ' +
      'lo que sale de la ley y de la norma del Consejo Técnico.',
  })
  @IsOptional()
  @aBooleano()
  @IsBoolean()
  incluirEstimados?: boolean;
}
