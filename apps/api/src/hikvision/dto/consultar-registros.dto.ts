import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ConsultarRegistrosDto {
  @ApiProperty({ example: '2026-08-19T00:00:00-06:00' })
  @IsISO8601()
  desde!: string;

  @ApiProperty({ example: '2026-08-19T23:59:59-06:00' })
  @IsISO8601()
  hasta!: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @ApiPropertyOptional({ default: 200, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  porPagina?: number;
}
