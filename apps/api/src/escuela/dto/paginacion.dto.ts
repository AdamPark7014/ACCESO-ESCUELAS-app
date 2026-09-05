import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/**
 * Paginación opcional, compatible hacia atrás.
 *
 * La regla, y es la que sujeta todo lo demás: **si no llega `pagina` ni
 * `porPagina`, la respuesta es el arreglo completo de siempre.** La web ya
 * consume `GET /alumnos` y `GET /familias` como colección entera y hay otro
 * agente trabajando en ella; cambiar la forma de la respuesta por defecto le
 * rompería las cuatro pantallas que dependen de ella.
 *
 * En cuanto llega uno de los dos parámetros, la respuesta pasa a ser un sobre
 * `{ total, pagina, porPagina, lista }` — con el total, porque sin él la
 * pantalla no puede dibujar «página 3 de 11». Es el mismo sobre que ya
 * devuelve `BitacoraService.consultar`, para no inventar un segundo dialecto.
 *
 * Los filtros (`q`, `grupoId`, …) NO cambian la forma: filtrar sin paginar
 * sigue devolviendo un arreglo. Filtrar es acotar la misma colección; paginar
 * es partirla, y solo lo segundo obliga a decir cuántas piezas hay.
 */
export class PaginacionDto {
  @ApiPropertyOptional({
    minimum: 1,
    description: 'Si se envía, la respuesta pasa a ser { total, pagina, porPagina, lista }',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 500, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  porPagina?: number;

  @ApiPropertyOptional({ description: 'Búsqueda por texto, sin distinguir mayúsculas ni acentos de más' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;
}

/** El sobre paginado. Mismo nombre de campos que `BitacoraService.consultar`. */
export interface Pagina<T> {
  total: number;
  pagina: number;
  porPagina: number;
  lista: T[];
}

/** ¿Pidió paginar? Basta con uno de los dos parámetros. */
export function pidioPaginar(q: PaginacionDto): boolean {
  return q.pagina !== undefined || q.porPagina !== undefined;
}

/** Normaliza a `skip`/`take` de Prisma. Solo tiene sentido si `pidioPaginar`. */
export function tramo(q: PaginacionDto): { pagina: number; porPagina: number; skip: number; take: number } {
  const porPagina = Math.min(Math.max(q.porPagina ?? 50, 1), 500);
  const pagina = Math.max(q.pagina ?? 1, 1);
  return { pagina, porPagina, skip: (pagina - 1) * porPagina, take: porPagina };
}
