import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginacionDto } from './paginacion.dto';

export const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;
export type Nivel = (typeof NIVELES)[number];

export const PENDIENTES_PADRON = ['sin-tutor', 'sin-autorizacion', 'sin-grupo'] as const;
export type PendientePadron = (typeof PENDIENTES_PADRON)[number];

export const FALTAS_CENSO = ['sin-portal', 'sin-tutores', 'sin-hijos', 'hijos-sin-tutor'] as const;
export type FaltaCenso = (typeof FALTAS_CENSO)[number];

/** `?x=true` llega como cadena; sin esto `IsBoolean` rechaza todo. */
const aBooleano = ({ value }: { value: unknown }) =>
  value === true || value === 'true' ? true : value === false || value === 'false' ? false : value;

/**
 * Filtros de `GET /tenants/:id/alumnos`.
 *
 * El filtrado sube al servidor porque la pantalla de alumnos hoy se trae los
 * 202 y filtra en el navegador: con mil alumnos eso son mil fichas viajando
 * para enseñar treinta.
 *
 * `q` NO busca por CURP a propósito. La CURP de un menor es dato personal y el
 * esquema lo dice en su comentario: no se loguea ni se exporta sin ARCO. Un
 * buscador que la acepta la deja escrita en la bitácora de cada tecleo.
 */
export class ListarAlumnosDto extends PaginacionDto {
  /** `q` (heredado) busca en el nombre del alumno, el de su familia y el de su grupo. */

  @ApiPropertyOptional({ description: 'Solo los de este grupo. «sin-grupo» trae los que no tienen.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  grupoId?: string;

  @ApiPropertyOptional({ enum: NIVELES })
  @IsOptional()
  @IsEnum(NIVELES)
  nivel?: Nivel;

  @ApiPropertyOptional({ description: 'true = solo inscritos; false = solo bajas. Sin él, todos.' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  activo?: boolean;

  /**
   * Pendientes operativos que antes solo cortaba el navegador sobre el padrón
   * entero. `sin-tutor` = sin adulto con facultad de consentir (incluye cero
   * tutores). `sin-autorizacion` = rostro aún no autorizado.
   * `sin-grupo` es equivalente a `grupoId=sin-grupo` (se acepta por simetría).
   */
  @ApiPropertyOptional({ enum: PENDIENTES_PADRON })
  @IsOptional()
  @IsEnum(PENDIENTES_PADRON)
  pendiente?: PendientePadron;
}

/** Filtros de `GET /tenants/:id/familias`. */
export class ListarFamiliasDto extends PaginacionDto {
  /** `q` (heredado) busca en el nombre de la familia, del tutor, su correo y el alumno. */

  @ApiPropertyOptional({
    description:
      'true = solo familias con algún adulto sin cuenta de portal (o con la cuenta apagada)',
  })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  sinPortal?: boolean;

  /**
   * Pendientes del censo. `sin-portal` es lo mismo que `sinPortal=true`.
   * Antes solo cortaban en el navegador sobre el censo entero.
   */
  @ApiPropertyOptional({ enum: FALTAS_CENSO })
  @IsOptional()
  @IsEnum(FALTAS_CENSO)
  falta?: FaltaCenso;
}

/** Filtros de `GET /tenants/:id/tutores` (vista Adultos). */
export class ListarTutoresDto extends PaginacionDto {
  @ApiPropertyOptional({
    description: 'true = solo adultos sin cuenta de portal (o con la cuenta apagada)',
  })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  sinPortal?: boolean;
}
