import { Body, Controller, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AsistenciaManualService } from './asistencia-manual.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

// T1-DOCENTE

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cuerpo de POST /tenants/:id/asistencia/manual.
 *
 * El DTO vive aquí y no en un `*.dto.ts` compartido a propósito: es el único
 * consumidor y así este turno no toca ningún archivo de otro.
 */
export class PaseDeListaManualDto {
  @ApiProperty({
    description: 'Alumnos que sí vinieron. Un docente, solo los de sus grupos vigentes.',
    type: [String],
  })
  @IsString({ each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  alumnoIds!: string[];

  @ApiPropertyOptional({
    example: '2026-09-07',
    description: 'Día escolar. Por omisión hoy; no se admite el futuro ni más de 30 días atrás.',
  })
  @IsOptional()
  @IsString()
  @Matches(FECHA, { message: 'La fecha va como YYYY-MM-DD.' })
  fecha?: string;

  @ApiPropertyOptional({
    enum: ['ENTRADA', 'SALIDA'],
    description: 'Por omisión ENTRADA: «vino». La salida se marca a mano casi nunca.',
  })
  @IsOptional()
  @IsIn(['ENTRADA', 'SALIDA'])
  sentido?: 'ENTRADA' | 'SALIDA';

  @ApiProperty({
    example: 'Lector de la puerta principal fuera de servicio toda la mañana',
    description:
      'OBLIGATORIO. Sin motivo, un marcaje manual es indistinguible de un favor, y dentro de seis meses nadie sabrá por qué esa fila existe.',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  motivo!: string;
}

/**
 * El pase de lista a mano.
 *
 * Controlador propio y no un método más de `EscuelaController` por dos
 * motivos: sus roles no son los de ahí (`DOCENTE` escribe, `OPERADOR` no) y
 * porque quien venga a auditar «¿quién puede escribir en AsistenciaMarcaje?»
 * tiene que encontrar la respuesta en un archivo, no repartida en cinco.
 *
 * Los dos escritores de esa tabla en producción son, desde hoy:
 *   1. `asistencia-proyeccion.service.ts` — origen TORNIQUETE, desde eventos.
 *   2. este — origen MANUAL, con autor y motivo.
 */
@ApiTags('asistencia')
@ApiBearerAuth('jwt')
@Ambito('disciplina')
@Controller('tenants/:tenantId')
export class AsistenciaManualController {
  constructor(private readonly manual: AsistenciaManualService) {}

  /**
   * `OPERADOR` queda fuera a propósito, aunque sí puede reproyectar: reproyectar
   * es volver a leer lo que la máquina vio; esto es afirmar que un niño vino.
   * Lo segundo lo firma quien estuvo en el salón.
   */
  @Auditar('asistencia.manual')
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('asistencia/manual')
  @ApiOperation({
    summary:
      'Pase de lista a mano (origen MANUAL, con autor y motivo). Idempotente por alumno, día y sentido. NO cuenta como puntualidad de torniquete.',
  })
  registrar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: PaseDeListaManualDto,
  ) {
    return this.manual.registrar(tenantId, quien, body);
  }
}
