import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ExpedienteService } from './expediente.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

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
@Ambito(...AMBITO_DE_CAPACIDAD.puedeVerExpediente)
@Controller('tenants/:tenantId')
export class ExpedienteController {
  constructor(private readonly expediente: ExpedienteService) {}

  /**
   * A2-EXPEDIENTE — esta lectura deja rastro.
   *
   * Los GET no se auditan por omisión, y con razón: llenarían la bitácora de
   * ruido. Este es la excepción que el propio decorador contempla («salvo los
   * que leen algo sensible»), y es la lectura más sensible del producto: una
   * sola respuesta trae las calificaciones de un menor, sus faltas, lo que su
   * familia debe, el teléfono y el correo de sus tutores y qué firmaron. Hay
   * precedente y es de menos: `escuela.qr-alumno` ya se audita, y eso es un
   * código de barras.
   *
   * Lo que queda registrado lo pone el interceptor global: quién preguntó
   * —con su rol y su plantel—, por QUÉ alumno (`params.alumnoId`), desde qué
   * IP, con qué agente, cuánto tardó y **cómo terminó**. Ese último dato es la
   * mitad del valor: el 403 de un docente pidiendo el expediente de un niño
   * que no es de sus grupos es exactamente lo que se quiere poder mirar
   * después, y sin esto no dejaba huella ninguna.
   *
   * No hay cuerpo que redactar —es un GET sin `body`— así que auditarlo no
   * copia ningún dato del menor a la bitácora: guarda quién lo miró, no lo
   * que vio.
   */
  @Auditar('expediente.leer')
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
