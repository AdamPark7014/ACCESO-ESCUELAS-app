import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AlumnosService } from './alumnos.service';
import { AsistenciaService } from './asistencia.service';
import { CobranzaService } from './cobranza.service';
import { ConsentimientoService } from './consentimiento.service';
import { DocentesService } from './docentes.service';
import { EnrolamientoService } from './enrolamiento.service';
import { RetiroHctService, type TipoRetiro } from './retiro-hct.service';
import { NivelesService } from './niveles.service';
import type { Proposito } from './dominio/consentimiento';
import { hoyEnZona } from './dominio/zona-escolar';
import { ActualizarAlumnoDto, CrearAlumnoDto } from './dto/alumnos.dto';
import { ListarAlumnosDto } from './dto/padron.dto';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { LecturaRecortada } from '../auth/decoradores/lectura-recortada.decorator';
import { PlantelEnteroGuard } from '../auth/guards/plantel-entero.guard';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { capacidadesDe, type RolUsuario } from '@escuela/dominio';
import { alumnoParaLista, recortarRespuesta, vistaDeContactos } from './dominio/padron-visible';

/** 403 para quien no ve el estado del rostro (caja y prefectura) en las rutas que solo hablan de eso. */
export function exigirEstadoBiometrico(quien: UsuarioActual): void {
  if (!vistaDeContactos(quien).biometria) {
    throw new ForbiddenException(
      'El estado del rostro y de la autorización facial lo ven administración, dirección, control escolar y orientación; tu cuenta no entra ahí.',
    );
  }
}

@ApiTags('escuela')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
@Ambito(...AMBITO_DE_CAPACIDAD.puedeVerAlumnos)
@Controller('tenants/:tenantId')
export class EscuelaController {
  constructor(
    private readonly alumnos: AlumnosService,
    private readonly consentimiento: ConsentimientoService,
    private readonly asistencia: AsistenciaService,
    private readonly cobranza: CobranzaService,
    private readonly enrolamiento: EnrolamientoService,
    private readonly niveles: NivelesService,
    private readonly docentes: DocentesService,
    private readonly retiro: RetiroHctService,
  ) {}

  @Get('alumnos')
  @ApiOperation({
    summary:
      'Padrón. Sin ?pagina ni ?porPagina devuelve la matrícula entera, como siempre; con ellos, { total, pagina, porPagina, lista }.',
  })
  async listarAlumnos(
    @Param('tenantId') tenantId: string,
    @Query() consulta: ListarAlumnosDto,
    @Usuario() quien: UsuarioActual,
  ) {
    // Caja y prefectura no ven el estado del rostro (05-12-2026, b): tampoco filtran por él.
    if (consulta.pendiente === 'sin-autorizacion') exigirEstadoBiometrico(quien);
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) {
        return consulta.pagina || consulta.porPagina
          ? {
              total: 0,
              pagina: Number(consulta.pagina) || 1,
              porPagina: Number(consulta.porPagina) || 50,
              lista: [],
            }
          : [];
      }
      if (
        consulta.grupoId &&
        consulta.grupoId !== 'sin-grupo' &&
        !grupoIds.includes(consulta.grupoId)
      ) {
        return consulta.pagina || consulta.porPagina
          ? {
              total: 0,
              pagina: Number(consulta.pagina) || 1,
              porPagina: Number(consulta.porPagina) || 50,
              lista: [],
            }
          : [];
      }
      return this.recortar(await this.alumnos.listar(tenantId, consulta, { grupoIds }), quien);
    }
    const recorte = await this.alumnos.recorteDeDireccion(tenantId, quien);
    return this.recortar(await this.alumnos.listar(tenantId, consulta, recorte), quien);
  }

  /** La lista no lleva CURP ni llave del rostro; los contactos de tutores, solo a quien atiende familias. */
  private recortar<T extends Record<string, unknown>>(r: T[] | { lista: T[] }, quien: UsuarioActual) {
    const vista = vistaDeContactos(quien);
    return recortarRespuesta(r, (a) => alumnoParaLista(a as never, vista));
  }

  /**
   * Indicadores del padrón (conteos + grupos con alumnos). Va ANTES de
   * `alumnos/:alumnoId/...` para que Nest no tome «resumen» como id.
   */
  @Get('alumnos/resumen')
  @ApiOperation({ summary: 'Conteos del padrón sin mandar la matrícula entera' })
  async resumenAlumnos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) {
        return {
          total: 0,
          activos: 0,
          bajas: 0,
          grupos: 0,
          sinGrupo: 0,
          sinTutor: 0,
          sinQuienAutorice: 0,
          sinAutorizacion: 0,
          gruposConAlumnos: [],
          niveles: [],
        };
      }
      return this.alumnos.resumen(tenantId, { grupoIds });
    }
    const r = await this.alumnos.resumen(
      tenantId,
      await this.alumnos.recorteDeDireccion(tenantId, quien),
    );
    // Caja y prefectura no ven cuántos menores están sin autorización facial (05-12-2026, b).
    return vistaDeContactos(quien).biometria ? r : { ...r, sinAutorizacion: null };
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Post('alumnos')
  /** Requiere familiaId del plantel (ABM en FamiliasController / UI Familias). */
  async crearAlumno(
    @Param('tenantId') tenantId: string,
    @Body() body: CrearAlumnoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirNuevoEnAlcance(tenantId, quien, {
      nivel: body.nivel,
      grupoId: body.grupoId,
      familiaId: body.familiaId,
    });
    return this.alumnos.crear({ tenantId, ...body });
  }

  // Corregir un alta ya no obliga a levantar una solicitud ARCO, que es el
  // procedimiento legal para que un padre EXIJA la rectificación y no el
  // deshacer de una secretaria.
  @Auditar('escuela.actualizar-alumno')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Patch('alumnos/:alumnoId')
  @ApiOperation({ summary: 'Corrige nombre, grupo, nivel, CURP, credencial o familia del alumno' })
  async actualizarAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: ActualizarAlumnoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    await this.alumnos.exigirCambioEnAlcance(tenantId, quien, alumnoId, body);
    return this.alumnos.actualizar(tenantId, alumnoId, body);
  }

  @Auditar('escuela.baja-alumno')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Delete('alumnos/:alumnoId')
  @ApiOperation({
    summary: 'Baja lógica (activo=false). No borra asistencia, calificaciones ni cargos.',
  })
  async darDeBajaAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.alumnos.darDeBaja(tenantId, alumnoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Ambito('control-escolar', 'acceso')
  @Get('alumnos/:alumnoId/consentimiento-facial')
  async veredicto(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    exigirEstadoBiometrico(quien);
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.consentimiento.veredictoFacial(tenantId, alumnoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Post('alumnos/:alumnoId/consentimientos')
  async otorgar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      tutorId: string;
      proposito: Proposito;
      medio: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
    },
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    // «Portal del tutor» quiere decir que lo firmó el tutor con su sesión; el
    // personal no puede registrarlo en su nombre (CUENTAS-F1, auditoría).
    if (body?.medio === 'PORTAL_TUTOR') {
      throw new BadRequestException(
        'El medio «portal del tutor» solo lo registra el tutor desde su portal. Usa firma autógrafa o electrónica.',
      );
    }
    return this.consentimiento.otorgar({ tenantId, alumnoId, ...body });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  // Enrolar manda niveles de acceso a Hikvision: es dar puertas, no control escolar.
  @Ambito('acceso')
  @Post('alumnos/:alumnoId/enrolar-rostro')
  async enrolar(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      personInfo: Record<string, unknown>;
      photoData?: string;
      photoUrl?: string;
      accessLevelList?: unknown[];
    },
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.enrolamiento.enrolarRostro({ tenantId, alumnoId, ...body });
  }

  // Crítica 7: bajas y rostros revocados que siguen en Hik-Connect.
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Get('hik-connect/retiros-pendientes')
  @ApiOperation({ summary: 'Bajas y rostros revocados que todavía están en Hik-Connect.' })
  async retirosPendientes(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    exigirEstadoBiometrico(quien);
    return this.retiro.pendientes(tenantId, (await this.alumnos.recorteDeDireccion(tenantId, quien))?.donde);
  }

  @Auditar('escuela.hik-connect.reintentar-retiros')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Post('hik-connect/retiros-pendientes/reintentar')
  async reintentarRetiros(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.retiro.reintentar(tenantId, (await this.alumnos.recorteDeDireccion(tenantId, quien))?.donde);
  }

  @Auditar('escuela.hik-connect.retiro-a-mano')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('control-escolar')
  @Post('hik-connect/retiros-pendientes/:alumnoId/hecho')
  @ApiOperation({ summary: 'Administración confirma que lo quitó a mano en Hik-Connect. body { tipo: BAJA | ROSTRO }' })
  async retiroHecho(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { tipo: TipoRetiro },
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.retiro.marcarResuelto(tenantId, alumnoId, body?.tipo);
  }

  // Re-enrolamiento por ciclo (ADR-0006): rostros sellados en un ciclo
  // anterior. Es una lista de trabajo para la escuela, no una alarma.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Ambito('acceso')
  @Get('reenrolamiento-pendiente')
  async reenrolamientoPendiente(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    exigirEstadoBiometrico(quien);
    return this.enrolamiento.pendientesDeReenrolamiento(
      tenantId,
      (await this.alumnos.recorteDeDireccion(tenantId, quien))?.donde,
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Ambito('acceso')
  @Post('asistencia/proyectar')
  proyectar(@Param('tenantId') tenantId: string) {
    return this.asistencia.proyectarDesdeEventos(tenantId);
  }

  /**
   * Matrícula mínima para el pase de lista. Sin familia/tutores: la pantalla
   * de asistencia no los usa y pedía el padrón gordo entero.
   */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerAsistencia)
  @Get('asistencia/roster')
  @ApiOperation({ summary: 'Roster ligero (id, nombre, activo, nivel, grupo) para asistencia' })
  async rosterAsistencia(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('grupoId') grupoId?: string,
  ) {
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) return [];
      if (grupoId && !grupoIds.includes(grupoId)) return [];
      return this.alumnos.rosterAsistencia(tenantId, grupoId ? { grupoId } : { grupoIds });
    }
    const recorte = await this.alumnos.recorteDeDireccion(tenantId, quien);
    return this.alumnos.rosterAsistencia(tenantId, {
      ...(grupoId ? { grupoId } : {}),
      ...(recorte ?? {}),
    });
  }

  /** TUTOR solo ve marcajes de sus hijos; DOCENTE, de sus grupos; staff, plantel. */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'TUTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerAsistencia)
  @Get('asistencia')
  async asistenciaDelDia(
    @Param('tenantId') tenantId: string,
    @Query('fecha') fecha: string,
    @Query('grupoId') grupoId: string | undefined,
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
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) return [];
      if (grupoId && !grupoIds.includes(grupoId)) return [];
      return this.asistencia.delDia(tenantId, dia, grupoId ? { grupoId } : { grupoIds });
    }
    const recorte = await this.alumnos.recorteDeDireccion(tenantId, quien);
    return this.asistencia.delDia(tenantId, dia, {
      ...(grupoId ? { grupoId } : {}),
      ...(recorte ?? {}),
    });
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('dinero')
  @UseGuards(PlantelEnteroGuard)
  @Post('cobranza/ciclos/:cicloId/emitir')
  emitir(@Param('tenantId') tenantId: string, @Param('cicloId') cicloId: string) {
    return this.cobranza.emitirCargosDelCiclo(tenantId, cicloId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('dinero')
  @UseGuards(PlantelEnteroGuard)
  // Lectura de cobranza que una dirección con nivel o carrera sí puede abrir: el servicio la recorta a su alcance.
  @LecturaRecortada()
  @Get('cobranza/resumen')
  resumen(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.cobranza.resumen(tenantId, quien);
  }

  // LMS / aula → AulaController (incluye TUTOR en lectura y comentarios)

  // Lectura local (sin HCT): recepción/operador la necesitan para pases de visita.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Ambito('acceso')
  @Get('niveles-acceso')
  listarNivelesAcceso(@Param('tenantId') tenantId: string) {
    return this.niveles.listarLocales(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Ambito('acceso')
  @Post('niveles-acceso/espejar')
  espejarNivelesAcceso(@Param('tenantId') tenantId: string) {
    return this.niveles.espejar(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Ambito('acceso')
  @Post('alumnos/:alumnoId/niveles-acceso')
  async asignarNivelAcceso(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { hctAccessLevelId: string },
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.niveles.asignarAlumno(tenantId, alumnoId, body.hctAccessLevelId);
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Ambito('acceso')
  @Post('alumnos/:alumnoId/niveles-acceso/quitar')
  async quitarNivelAcceso(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: { hctAccessLevelId: string },
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.niveles.quitarAlumno(tenantId, alumnoId, body.hctAccessLevelId);
  }

  @Auditar('escuela.qr-alumno')
  @Roles('ADMIN', 'DIRECTOR')
  // El QR vivo abre puertas.
  @Ambito('acceso')
  @Get('alumnos/:alumnoId/qr')
  async qrAlumno(
    @Param('tenantId') tenantId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.alumnos.exigirEnAlcance(tenantId, quien, alumnoId);
    return this.enrolamiento.qrDeAlumno(tenantId, alumnoId);
  }

  // F3-PAGOS — checkout / condonar / listar cargos: PagosController
  // (webhooks públicos: PagosWebhookController)

  // WEB-COBRO — listado de ciclos para emitir cargos / publicar boletas
  // El maestro también: su jornada dice qué periodo está abierto (solo lectura).
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeListarCiclos)
  @Get('ciclos')
  listarCiclos(@Param('tenantId') tenantId: string) {
    return this.cobranza.listarCiclos(tenantId);
  }
}
