import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { DocentesService } from './docentes.service';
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
    // S3-ACADEMICO — la vigencia del docente se resuelve en un solo sitio.
    private readonly docentes: DocentesService,
  ) {}

  /**
   * Un TUTOR ve el aula de sus hijos, no la del plantel. El resto de módulos
   * (asistencia, boletas, cargos) ya filtraban así; grupos, cursos y
   * calendario devolvían el colegio entero a cualquier padre con sesión.
   *
   * El tutorId se resuelve con el mismo camino que el portal familia, para no
   * inventar una segunda forma de contestar la misma pregunta.
   *
   * S3-ACADEMICO — y un DOCENTE ve los cursos que da HOY, no el plantel.
   * Antes veía todo, porque «docente» contaba como staff. Con `DocenteCurso`
   * y su `hasta` eso ya no se sostiene: la suplente de marzo tiene que dejar
   * de ver el grupo en mayo, y un maestro mirando grupos que no da es una
   * fuga de datos de menores. Dirección, administración y operación siguen
   * viendo el colegio entero.
   */
  private async alcanceDe(
    tenantId: string,
    quien: UsuarioActual,
  ): Promise<AlcanceAula | undefined> {
    if (quien.rol === 'TUTOR') {
      const tutorId = this.familia.resolverTutorId(quien);
      return { grupoIds: await this.lms.gruposDelTutor(tenantId, tutorId) };
    }
    if (quien.rol === 'DOCENTE') {
      const [cursoIds, grupoIds] = await Promise.all([
        this.docentes.cursoIdsVigentes(tenantId, quien.id),
        this.docentes.grupoIdsVigentes(tenantId, quien.id),
      ]);
      return { grupoIds, cursoIds };
    }
    return undefined;
  }

  /**
   * Escribir sobre un curso (tarea, material, rúbrica) exige darlo hoy.
   * Sin esto el recorte de lectura sería decorativo: se leería solo lo suyo
   * pero se podría escribir en cualquier curso del colegio.
   */
  private async exigirCurso(tenantId: string, cursoId: string, quien: UsuarioActual) {
    if (await this.docentes.puedeConCurso(tenantId, cursoId, quien)) return;
    throw new ForbiddenException({
      error: 'CURSO_FUERA_DE_VIGENCIA',
      message: 'Solo puedes trabajar sobre los cursos que das actualmente.',
    });
  }

  @Get('grupos')
  async grupos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.grupos(tenantId, await this.alcanceDe(tenantId, quien));
  }

  @Get('cursos')
  async cursos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.cursos(tenantId, await this.alcanceDe(tenantId, quien));
  }

  @Get('cursos/:cursoId')
  async curso(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.curso(tenantId, cursoId, await this.alcanceDe(tenantId, quien));
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('cursos')
  crearCurso(
    @Param('tenantId') tenantId: string,
    @Body()
    body: { grupoId: string; nombre: string; docenteUsuarioId?: string; materiaId?: string },
  ) {
    return this.lms.crearCurso(
      tenantId,
      body.grupoId,
      body.nombre,
      body.docenteUsuarioId,
      body.materiaId, // S3-ACADEMICO
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('cursos/:cursoId/tareas')
  async crearTarea(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: { titulo: string; descripcion?: string; venceEn?: string; rubricaId?: string },
  ) {
    await this.exigirCurso(tenantId, cursoId, quien); // S3-ACADEMICO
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
  async agregarMaterial(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { titulo: string; url: string; tareaId?: string },
  ) {
    await this.exigirCurso(tenantId, cursoId, quien); // S3-ACADEMICO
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

  /**
   * S3-ACADEMICO — sin `cursoId` un docente veía las rúbricas de todo el
   * plantel. Ahora se recorta a las suyas: las de sus cursos y las sueltas
   * (sin curso), que son plantillas del colegio.
   */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('rubricas')
  async rubricas(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('cursoId') cursoId?: string,
  ) {
    if (cursoId) await this.exigirCurso(tenantId, cursoId, quien);
    return this.lms.rubricas(tenantId, cursoId, await this.alcanceDe(tenantId, quien));
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Post('rubricas')
  async crearRubrica(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre: string; cursoId?: string },
  ) {
    if (body.cursoId) await this.exigirCurso(tenantId, body.cursoId, quien); // S3-ACADEMICO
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
      await this.alcanceDe(tenantId, quien),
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
