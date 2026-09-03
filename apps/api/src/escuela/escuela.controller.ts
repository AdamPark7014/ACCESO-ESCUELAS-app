import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { CobranzaService } from './cobranza.service';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';
import { LmsService } from './lms.service';
import type { Proposito } from './dominio/consentimiento';

@ApiTags('escuela')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId')
export class EscuelaController {
  constructor(
    private readonly alumnos: AlumnosService,
    private readonly consentimiento: ConsentimientoService,
    private readonly asistencia: AsistenciaService,
    private readonly cobranza: CobranzaService,
    private readonly lms: LmsService,
    private readonly enrolamiento: EnrolamientoService,
  ) {}

  @Get('alumnos')
  listarAlumnos(@Param('tenantId') tenantId: string) {
    return this.alumnos.listar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('alumnos')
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

  @Post('asistencia/proyectar')
  proyectar(@Param('tenantId') tenantId: string) {
    return this.asistencia.proyectarDesdeEventos(tenantId);
  }

  @Get('asistencia')
  asistenciaDelDia(
    @Param('tenantId') tenantId: string,
    @Query('fecha') fecha: string,
  ) {
    const dia = fecha ?? new Date().toISOString().slice(0, 10);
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

  @Get('cursos')
  cursos(@Param('tenantId') tenantId: string) {
    return this.lms.cursos(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('cursos')
  crearCurso(
    @Param('tenantId') tenantId: string,
    @Body() body: { grupoId: string; nombre: string; docenteUsuarioId?: string },
  ) {
    return this.lms.crearCurso(tenantId, body.grupoId, body.nombre, body.docenteUsuarioId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('cursos/:cursoId/tareas')
  crearTarea(
    @Param('cursoId') cursoId: string,
    @Body() body: { titulo: string; descripcion?: string; venceEn?: string },
  ) {
    return this.lms.crearTarea(
      cursoId,
      body.titulo,
      body.descripcion ?? '',
      body.venceEn ? new Date(body.venceEn) : undefined,
    );
  }
}
