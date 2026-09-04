import { Body, Controller, ForbiddenException, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { CobranzaService } from './cobranza.service';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';
import { NivelesService } from './niveles.service';
import type { Proposito } from './dominio/consentimiento';
import { hoyEnZona } from './dominio/zona-escolar';

@ApiTags('escuela')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId')
export class EscuelaController {
  constructor(
    private readonly alumnos: AlumnosService,
    private readonly consentimiento: ConsentimientoService,
    private readonly asistencia: AsistenciaService,
    private readonly cobranza: CobranzaService,
    private readonly enrolamiento: EnrolamientoService,
    private readonly niveles: NivelesService,
  ) {}

  @Get('alumnos')
  listarAlumnos(@Param('tenantId') tenantId: string) {
    return this.alumnos.listar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('alumnos')
  /** Requiere familiaId del plantel (ABM en FamiliasController / UI Familias). */
  crearAlumno(
    @Param('tenantId') tenantId: string,
    @Body()
    body: {
      nombre: string;
      hctPersonId: string;
      familiaId: string;
      grupoId?: string;
      nivel: 'PREESCOLAR' | 'PRIMARIA' | 'SECUNDARIA' | 'PREPARATORIA';
      credencialAlterna?: boolean;
    },
  ) {
    return this.alumnos.crear({ tenantId, ...body });
  }

  @Get('alumnos/:alumnoId/consentimiento-facial')
  veredicto(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
  ) {
    return this.consentimiento.veredictoFacial(tenantId, alumnoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('alumnos/:alumnoId/consentimientos')
  otorgar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body()
    body: {
      tutorId: string;
      proposito: Proposito;
      medio: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
    },
  ) {
    return this.consentimiento.otorgar({ tenantId, alumnoId, ...body });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('alumnos/:alumnoId/enrolar-rostro')
  enrolar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body()
    body: {
      personInfo: Record<string, unknown>;
      photoData?: string;
      photoUrl?: string;
      accessLevelList?: unknown[];
    },
  ) {
    return this.enrolamiento.enrolarRostro({ tenantId, alumnoId, ...body });
  }

  // Re-enrolamiento por ciclo (ADR-0006): rostros sellados en un ciclo
  // anterior. Es una lista de trabajo para la escuela, no una alarma.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Get('reenrolamiento-pendiente')
  reenrolamientoPendiente(@Param('tenantId') tenantId: string) {
    return this.enrolamiento.pendientesDeReenrolamiento(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'SUPER_ADMIN')
  @Post('asistencia/proyectar')
  proyectar(@Param('tenantId') tenantId: string) {
    return this.asistencia.proyectarDesdeEventos(tenantId);
  }

  /** TUTOR solo ve marcajes de sus hijos; staff ve el plantel. */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'TUTOR', 'SUPER_ADMIN')
  @Get('asistencia')
  asistenciaDelDia(
    @Param('tenantId') tenantId: string,
    @Query('fecha') fecha: string,
    @Usuario() quien: UsuarioActual,
  ) {
    // Sin ?fecha, «hoy» es el del colegio. `toISOString()` daba el de UTC y
    // después de las 18:00 locales el panel pedía el día siguiente.
    const dia = fecha ?? hoyEnZona();
    if (quien.rol === 'TUTOR') {
      if (!quien.tutorId) {
        throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
      }
      return this.asistencia.delDia(tenantId, dia, { tutorId: quien.tutorId });
    }
    return this.asistencia.delDia(tenantId, dia);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cobranza/ciclos/:cicloId/emitir')
  emitir(@Param('tenantId') tenantId: string, @Param('cicloId') cicloId: string) {
    return this.cobranza.emitirCargosDelCiclo(tenantId, cicloId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cobranza/resumen')
  resumen(@Param('tenantId') tenantId: string) {
    return this.cobranza.resumen(tenantId);
  }

  // LMS / aula → AulaController (incluye TUTOR en lectura y comentarios)

  // Lectura local (sin HCT): recepción/operador la necesitan para pases de visita.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get('niveles-acceso')
  listarNivelesAcceso(@Param('tenantId') tenantId: string) {
    return this.niveles.listarLocales(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Post('niveles-acceso/espejar')
  espejarNivelesAcceso(@Param('tenantId') tenantId: string) {
    return this.niveles.espejar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Post('alumnos/:alumnoId/niveles-acceso')
  asignarNivelAcceso(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { hctAccessLevelId: string },
  ) {
    return this.niveles.asignarAlumno(tenantId, alumnoId, body.hctAccessLevelId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Post('alumnos/:alumnoId/niveles-acceso/quitar')
  quitarNivelAcceso(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { hctAccessLevelId: string },
  ) {
    return this.niveles.quitarAlumno(tenantId, alumnoId, body.hctAccessLevelId);
  }

  @Auditar('escuela.qr-alumno')
  @Roles('ADMIN', 'DIRECTOR')
  @Get('alumnos/:alumnoId/qr')
  qrAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
  ) {
    return this.enrolamiento.qrDeAlumno(tenantId, alumnoId);
  }

  // F3-PAGOS — checkout / condonar / listar cargos: PagosController
  // (webhooks públicos: PagosWebhookController)

  // WEB-COBRO — listado de ciclos para emitir cargos / publicar boletas
  @Get('ciclos')
  listarCiclos(@Param('tenantId') tenantId: string) {
    return this.cobranza.listarCiclos(tenantId);
  }
}
