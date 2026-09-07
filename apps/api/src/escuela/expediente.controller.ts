import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ExpedienteService } from './expediente.service';

/**
 * T1-EXPEDIENTE — el expediente del alumno, en una sola respuesta.
 *
 * Va en su propio controlador y no dentro de `EscuelaController` por una razón
 * de permisos, no de orden: aquel lleva `@Roles('ADMIN','DIRECTOR','DOCENTE',
 * 'OPERADOR','SUPER_ADMIN')` en la clase, y el expediente necesita justo lo
 * contrario en los dos extremos —**sí** al TUTOR, que ve el de sus hijos, y
 * **no** a OPERADOR, que abre puertas y no tiene por qué leer las
 * calificaciones ni la deuda de un menor—. Meterlo allí obligaría a pelearse
 * con el decorador de la clase en cada ruta.
 *
 * RECEPCION tampoco entra: da de alta visitas.
 *
 * El guard recorta por rol; quién puede ver a QUÉ niño lo decide el servicio,
 * que es donde vive el vínculo con la familia y la vigencia del docente.
 */
@ApiTags('expediente')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId')
export class ExpedienteController {
  constructor(private readonly expediente: ExpedienteService) {}

  @Get('alumnos/:alumnoId/expediente')
  @ApiOperation({
    summary:
      'Todo sobre un alumno en una respuesta: quién es, su grupo, su asistencia del periodo, sus calificaciones por materia, sus entregas, su saldo, su familia y sus consentimientos. Tutor: solo sus hijos. Docente: solo los alumnos de sus grupos vigentes, y sin dinero ni firmas.',
  })
  del(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.expediente.delAlumno(tenantId, alumnoId, quien);
  }
}
