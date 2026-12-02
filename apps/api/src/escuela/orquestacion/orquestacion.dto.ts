import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { EFECTOS } from '../dominio/orquestacion';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const TIPOS = ['ALUMNO', 'DOCENTE', 'STAFF'] as const;
const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;
const SENTIDOS = ['ENTRADA', 'SALIDA', 'CUALQUIERA'] as const;
const CALENDARIOS = ['SIEMPRE', 'SOLO_LABORABLES', 'SOLO_NO_LABORABLES'] as const;
const SEVERIDADES = ['INFO', 'ATENCION', 'URGENTE'] as const;

/**
 * Cuerpo de alta y edición de una regla. En la edición todo es opcional; la
 * coherencia del conjunto (vigencia al revés, tolerancia sin minutos, permiso
 * sin destinatario) la revisa `validarRegla` del dominio, que se prueba sin
 * Nest y que el formulario del panel también ejecuta.
 */
export class ReglaAccesoDto {
  @ApiPropertyOptional({ example: 'Salida en horario de clase' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  nombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  descripcion?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  activa?: boolean;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(-100)
  @Max(100)
  prioridad?: number;

  @ApiPropertyOptional({ enum: EFECTOS })
  @IsOptional()
  @IsIn(EFECTOS as unknown as string[])
  efecto?: (typeof EFECTOS)[number];

  @ApiPropertyOptional({ enum: TIPOS, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(TIPOS as unknown as string[], { each: true })
  tiposPersona?: (typeof TIPOS)[number][];

  @ApiPropertyOptional({ enum: NIVELES, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(NIVELES as unknown as string[], { each: true })
  niveles?: (typeof NIVELES)[number][];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  grupoIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Ids de Persona (permisos individuales)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  personaIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  puertaIds?: string[];

  @ApiPropertyOptional({ enum: SENTIDOS })
  @IsOptional()
  @IsIn(SENTIDOS as unknown as string[])
  sentido?: (typeof SENTIDOS)[number];

  @ApiPropertyOptional({ type: [Number], example: [1, 2, 3, 4, 5] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  diasSemana?: number[];

  @ApiPropertyOptional({ example: '08:00' })
  @IsOptional()
  @Matches(HHMM, { message: 'horaDesde va como HH:MM en 24 h.' })
  horaDesde?: string | null;

  @ApiPropertyOptional({ example: '13:00' })
  @IsOptional()
  @Matches(HHMM, { message: 'horaHasta va como HH:MM en 24 h.' })
  horaHasta?: string | null;

  @ApiPropertyOptional({ example: '2026-11-24' })
  @IsOptional()
  @Matches(FECHA, { message: 'vigenteDesde va como AAAA-MM-DD.' })
  vigenteDesde?: string | null;

  @ApiPropertyOptional({ example: '2026-11-28' })
  @IsOptional()
  @Matches(FECHA, { message: 'vigenteHasta va como AAAA-MM-DD.' })
  vigenteHasta?: string | null;

  @ApiPropertyOptional({ enum: CALENDARIOS })
  @IsOptional()
  @IsIn(CALENDARIOS as unknown as string[])
  calendario?: (typeof CALENDARIOS)[number];

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  toleranciaMin?: number | null;

  @ApiPropertyOptional({ enum: SEVERIDADES })
  @IsOptional()
  @IsIn(SEVERIDADES as unknown as string[])
  severidad?: (typeof SEVERIDADES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  mensaje?: string | null;
}

/** POST /reglas-acceso/simular: un paso hipotético y, si se quiere, un borrador. */
export class SimularPasoDto {
  @ApiProperty({ enum: TIPOS })
  @IsIn(TIPOS as unknown as string[])
  tipoPersona!: (typeof TIPOS)[number];

  @ApiPropertyOptional({ description: 'Persona concreta: completa nivel y grupo desde la base.' })
  @IsOptional()
  @IsString()
  personaId?: string;

  @ApiPropertyOptional({ enum: NIVELES })
  @IsOptional()
  @IsIn(NIVELES as unknown as string[])
  nivel?: (typeof NIVELES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grupoId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  puertaId?: string;

  @ApiProperty({ enum: ['ENTRADA', 'SALIDA'] })
  @IsIn(['ENTRADA', 'SALIDA'])
  sentido!: 'ENTRADA' | 'SALIDA';

  @ApiProperty({ example: '2026-11-24' })
  @Matches(FECHA, { message: 'fecha va como AAAA-MM-DD.' })
  fecha!: string;

  @ApiProperty({ example: '10:30' })
  @Matches(HHMM, { message: 'hora va como HH:MM en 24 h.' })
  hora!: string;

  @ApiPropertyOptional({ description: 'Incluir también las reglas apagadas.' })
  @IsOptional()
  @IsBoolean()
  incluirInactivas?: boolean;

  @ApiPropertyOptional({ type: ReglaAccesoDto, description: 'Regla sin guardar, para probarla.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReglaAccesoDto)
  borrador?: ReglaAccesoDto;
}

export class ListarAlertasDto {
  @ApiPropertyOptional({ enum: ['ABIERTA', 'ATENDIDA', 'DESCARTADA', 'TODAS'] })
  @IsOptional()
  @IsIn(['ABIERTA', 'ATENDIDA', 'DESCARTADA', 'TODAS'])
  estado?: 'ABIERTA' | 'ATENDIDA' | 'DESCARTADA' | 'TODAS';

  @ApiPropertyOptional({ enum: SEVERIDADES })
  @IsOptional()
  @IsIn(SEVERIDADES as unknown as string[])
  severidad?: (typeof SEVERIDADES)[number];

  @ApiPropertyOptional({ example: '2026-11-24' })
  @IsOptional()
  @Matches(FECHA)
  desde?: string;

  @ApiPropertyOptional({ example: '2026-11-24' })
  @IsOptional()
  @Matches(FECHA)
  hasta?: string;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limite?: number;
}

export class AtenderAlertaDto {
  @ApiProperty({ enum: ['ATENDIDA', 'DESCARTADA'] })
  @IsIn(['ATENDIDA', 'DESCARTADA'])
  estado!: 'ATENDIDA' | 'DESCARTADA';

  @ApiPropertyOptional({ example: 'Lo recogió su mamá con permiso verbal; se registró en dirección.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;
}
