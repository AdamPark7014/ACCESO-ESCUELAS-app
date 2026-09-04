import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { LmsService, type AlcanceAula } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * Aula / LMS. Separado de EscuelaController para poder incluir TUTOR en lectura
 * y comentarios sin abrir el resto de rutas escolares a padres.
 */
@ApiTags('aula')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId')
export class AulaController {
  constructor(
    private readonly lms: LmsService,
    private readonly prisma: PrismaService,
    private readonly familia: PortalFamiliaService,
  ) {}

  /**
   * Un TUTOR ve el aula de sus hijos, no la del plantel. El resto de módulos
   * (asistencia, boletas, cargos) ya filtraban así; grupos, cursos y
   * calendario devolvían el colegio entero a cualquier padre con sesión.
   *
   * El tutorId se resuelve con el mismo camino que el portal familia, para no
   * inventar una segunda forma de contestar la misma pregunta.
   */
  private async alcanceDeTutor(
    tenantId: string,
    quien: UsuarioActual,
  ): Promise<AlcanceAula | undefined> {
    if (quien.rol !== 'TUTOR') return undefined;
    const tutorId = this.familia.resolverTutorId(quien);
    return { grupoIds: await this.lms.gruposDelTutor(tenantId, tutorId) };
  }

  @Get('grupos')
  async grupos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.grupos(tenantId, await this.alcanceDeTutor(tenantId, quien));
  }

  @Get('cursos')
  async cursos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.cursos(tenantId, await this.alcanceDeTutor(tenantId, quien));
  }

  @Get('cursos/:cursoId')
  async curso(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.curso(tenantId, cursoId, await this.alcanceDeTutor(tenantId, quien));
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
    @Body()
    body: { titulo: string; descripcion?: string; venceEn?: string; rubricaId?: string },
  ) {
    return this.lms.crearTarea(
      cursoId,
      body.titulo,
      body.descripcion ?? '',
      body.venceEn ? new Date(body.venceEn) : undefined,
      body.rubricaId,
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('cursos/:cursoId/materiales')
  agregarMaterial(
    @Param('cursoId') cursoId: string,
    @Body() body: { titulo: string; url: string; tareaId?: string },
  ) {
    return this.lms.agregarMaterial(cursoId, body.titulo, body.url, body.tareaId);
  }

  @Get('tareas/:tareaId/comentarios')
  comentarios(@Param('tareaId') tareaId: string) {
    return this.lms.comentarios(tareaId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
  @Post('tareas/:tareaId/comentarios')
  async comentar(
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { cuerpo: string; autorUsuarioId?: string },
  ) {
    if (quien.rol === 'TUTOR') {
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: quien.id },
        select: { tutorId: true },
      });
      return this.lms.comentar(tareaId, body.cuerpo, {
        autorTutorId: usuario?.tutorId ?? undefined,
        autorUsuarioId: body.autorUsuarioId ?? quien.id,
      });
    }
    return this.lms.comentar(tareaId, body.cuerpo, {
      autorUsuarioId: body.autorUsuarioId ?? quien.id,
    });
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('rubricas')
  rubricas(
    @Param('tenantId') tenantId: string,
    @Query('cursoId') cursoId?: string,
  ) {
    return this.lms.rubricas(tenantId, cursoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('rubricas')
  crearRubrica(
    @Param('tenantId') tenantId: string,
    @Body() body: { nombre: string; cursoId?: string },
  ) {
    return this.lms.crearRubrica(tenantId, body.nombre, body.cursoId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('rubricas/:rubricaId/criterios')
  agregarCriterio(
    @Param('rubricaId') rubricaId: string,
    @Body() body: { nombre: string; maxPuntos: number },
  ) {
    return this.lms.agregarCriterio(rubricaId, body.nombre, body.maxPuntos);
  }

  @Get('rubricas/:rubricaId/puntos-maximos')
  puntosMaximos(@Param('rubricaId') rubricaId: string) {
    return this.lms.puntosMaximos(rubricaId);
  }

  @Get('calendario')
  async calendario(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.lms.eventosCalendario(
      tenantId,
      desde ? new Date(desde) : undefined,
      hasta ? new Date(hasta) : undefined,
      await this.alcanceDeTutor(tenantId, quien),
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('calendario')
  crearEvento(
    @Param('tenantId') tenantId: string,
    @Body()
    body: { titulo: string; inicia: string; termina: string; cursoId?: string },
  ) {
    return this.lms.crearEvento(
      tenantId,
      body.titulo,
      new Date(body.inicia),
      new Date(body.termina),
      body.cursoId,
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN')
  @Post('tareas/:tareaId/entregas')
  entregar(
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { alumnoId: string },
  ) {
    return this.lms.entregar(tareaId, body.alumnoId, {
      usuarioId: quien.id,
      rol: quien.rol,
    });
  }
}
