import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { FichaMedicaService } from './ficha-medica.service';

/**
 * Ficha médica y de emergencia. Mismos papeles que el expediente: ni
 * operación, ni recepción, ni caja. Las dos rutas se auditan: la lectura
 * guarda quién miró la salud de qué niño (no lo que vio) y la escritura,
 * quién la cambió.
 */
@ApiTags('ficha-medica')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeVerFichaMedica)
@Controller('tenants/:tenantId')
export class FichaMedicaController {
  constructor(private readonly fichas: FichaMedicaService) {}

  @Auditar('ficha-medica.leer')
  @Get('alumnos/:alumnoId/ficha-medica')
  @ApiOperation({ summary: 'Ficha médica y de emergencia. Docente: sin seguro ni médico.' })
  leer(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.fichas.leer(tenantId, alumnoId, quien);
  }

  // Escribir es más estrecho que leer: de los papeles por ámbito solo control
  // escolar (captura el formato en papel). Prefectura y orientación consultan.
  @Ambito('control-escolar')
  @Auditar('ficha-medica.guardar')
  @Put('alumnos/:alumnoId/ficha-medica')
  @ApiOperation({
    summary:
      'Reemplaza la ficha. Tutor: la de sus hijos. Escuela: con DATOS_SALUD vigente. Manda `version` para no pisar a nadie (409).',
  })
  guardar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() cuerpo: unknown,
  ) {
    return this.fichas.guardar(tenantId, alumnoId, quien, cuerpo);
  }
}
