import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { DocentesService } from './docentes.service';
import { LmsService, type AlcanceAula } from './lms.service';
import { ClaseService } from './clase.service';
import type { ArchivoSubido } from './entregas.service';
import { MAX_BYTES_ARCHIVO } from './dominio/intento';
import { alcanceSoloMio, pideSoloMios } from './dominio/solo-mios';
import { alcanceParaListar, dondeGrupo, exigirGrupoIdEnAlcance } from './alcance-direccion';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { PortalFamiliaService } from './portal-familia.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { visiblePorUnidad } from './dominio/unidades';
import { cursoIdsDe, inscritosEn } from './inscripcion-seccion';

/**
 * Aula / LMS. Separado de EscuelaController para poder incluir TUTOR en lectura
 * y comentarios sin abrir el resto de rutas escolares a padres.
 */
/** El 403 del hilo público de la tarea (05-12-2026, d): dice a dónde se escribe ahora. */
function comentariosPrivados() {
  return new ForbiddenException({
    error: 'COMENTARIOS_PRIVADOS',
    message:
      'Los comentarios de una tarea ya no son públicos para el grupo: la conversación es privada entre el maestro, el alumno y su familia. Escribe en «Mensajes privados» de la tarea.',
  });
}

@ApiTags('aula')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class AulaController {
  constructor(
    private readonly lms: LmsService,
    private readonly prisma: PrismaService,
    private readonly familia: PortalFamiliaService,
    // S3-ACADEMICO — la vigencia del docente se resuelve en un solo sitio.
    private readonly docentes: DocentesService,
    private readonly clase: ClaseService,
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
      const [grupoIds, hijos] = await Promise.all([
        this.lms.gruposDelTutor(tenantId, tutorId),
        this.prisma.alumno.findMany({
          where: { tenantId, tutores: { some: { tutorId } } },
          select: { id: true },
        }),
      ]);
      const alumnoIds = hijos.map((h) => h.id);
      // Bloque 3: las clases de los hijos salen de sus inscripciones, no de su grupo.
      return { grupoIds, cursoIds: await cursoIdsDe(this.prisma, tenantId, alumnoIds), alumnoIds };
    }
    // CUENTAS-F1 — el alumno ve el aula de su grupo, igual que su tutor la de él.
    if (quien.rol === 'ALUMNO') {
      if (!quien.alumnoId) return { grupoIds: [], alumnoIds: [] };
      const alumno = await this.prisma.alumno.findFirst({
        where: { id: quien.alumnoId, tenantId, activo: true },
        select: { grupoId: true },
      });
      // Bloque 3: sus clases son aquellas en las que está inscrito (un alumno de baja no tiene ninguna vigente).
      return {
        grupoIds: alumno?.grupoId ? [alumno.grupoId] : [],
        cursoIds: alumno ? await cursoIdsDe(this.prisma, tenantId, [quien.alumnoId]) : [],
        alumnoIds: [quien.alumnoId],
      };
    }
    if (quien.rol === 'DOCENTE') {
      const [cursoIds, grupoIds, cursoIdsCalificables] = await Promise.all([
        // Lectura: lo que da más lo de sus papeles con alcance (coordinador, titular).
        this.docentes.cursoIdsDeLectura(tenantId, quien.id),
        this.docentes.grupoIdsVigentes(tenantId, quien.id),
        this.docentes.cursoIdsVigentes(tenantId, quien.id),
      ]);
      return { grupoIds, cursoIds, cursoIdsCalificables };
    }
    // Dirección con nivel o carrera (05-12-2026, a): los grupos de lo suyo, sin recorte por
    // alumno ni por curso; sin asignar, 403. Administración y rectoría: todo (`undefined`).
    const dir = await alcanceParaListar(this.prisma, tenantId, quien);
    if (dir.tipo !== 'TODO') {
      const grupos = await this.prisma.grupoEscolar.findMany({
        where: { tenantId, ...dondeGrupo(dir) },
        select: { id: true },
      });
      return { grupoIds: grupos.map((g) => g.id) };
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

  /** Lectura/escritura sobre una tarea: el curso tiene que estar en el alcance del actor. */
  private async exigirTarea(
    tenantId: string,
    tareaId: string,
    quien: UsuarioActual,
  ): Promise<string> {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { cursoId: true, curso: { select: { grupoId: true } } },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');

    if (quien.rol === 'TUTOR' || quien.rol === 'ALUMNO') {
      const alcance = await this.alcanceDe(tenantId, quien);
      if (!alcance?.cursoIds?.includes(tarea.cursoId)) {
        throw new ForbiddenException('No puedes ver tareas de ese curso');
      }
      return tarea.cursoId;
    }

    if (quien.rol === 'DOCENTE') {
      await this.exigirCurso(tenantId, tarea.cursoId, quien);
      return tarea.cursoId;
    }

    // Dirección con nivel o carrera: la tarea de otro nivel o carrera no se abre.
    await exigirGrupoIdEnAlcance(this.prisma, tenantId, quien, tarea.curso.grupoId);
    return tarea.cursoId;
  }

  /**
   * T1-CALIFICAR — la puerta de todo lo que califica.
   *
   * `exigirTarea` sirve para leer y comentar, y por eso deja pasar al TUTOR y
   * a cualquier rol que no sea DOCENTE. Calificar no: la lista de entregas de
   * un grupo con sus notas es el expediente de treinta menores, y escribir la
   * nota es un acto que se audita. Aquí solo entran quien da el curso HOY
   * —`puedeConCurso()`, que resuelve la vigencia en un único sitio— y
   * dirección.
   */
  private async exigirTareaCalificable(
    tenantId: string,
    tareaId: string,
    quien: UsuarioActual,
  ): Promise<string> {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { cursoId: true },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    await this.exigirCurso(tenantId, tarea.cursoId, quien);
    return tarea.cursoId;
  }

  /** Rúbricas de curso exigen alcance; las sueltas (plantel) solo dirección escribe. */
  private async exigirRubrica(
    tenantId: string,
    rubricaId: string,
    quien: UsuarioActual,
    escribir = false,
  ) {
    const rubrica = await this.prisma.rubrica.findFirst({
      where: { id: rubricaId, tenantId },
      select: { cursoId: true, curso: { select: { grupoId: true } } },
    });
    if (!rubrica) throw new NotFoundException('Rúbrica no encontrada');
    if (!rubrica.cursoId) {
      if (escribir && !['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'].includes(quien.rol)) {
        throw new ForbiddenException('Solo dirección puede modificar rúbricas del plantel');
      }
      return;
    }
    if (quien.rol === 'TUTOR' || quien.rol === 'ALUMNO') {
      const alcance = await this.alcanceDe(tenantId, quien);
      if (!alcance?.cursoIds?.includes(rubrica.cursoId)) {
        throw new ForbiddenException('No puedes ver rúbricas de ese curso');
      }
      return;
    }
    if (quien.rol === 'DOCENTE') {
      await this.exigirCurso(tenantId, rubrica.cursoId, quien);
      return;
    }
    // Dirección con nivel o carrera: solo las rúbricas de los cursos de lo suyo.
    await exigirGrupoIdEnAlcance(this.prisma, tenantId, quien, rubrica.curso!.grupoId);
  }

  // Los nombres de los grupos también los necesita quien consulta el horario
  // (prefectura, control escolar, orientación), no solo lo académico.
  @Ambito('academico', ...AMBITO_DE_CAPACIDAD.puedeVerHorario)
  @Get('grupos')
  async grupos(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.lms.grupos(tenantId, await this.alcanceDe(tenantId, quien));
  }

  /**
   * `?mios=1` (A-21): al DOCENTE, solo los cursos que da hoy. Sin el
   * parámetro sigue viendo también los de los grupos donde es titular o
   * coordina; el panel de entrada lo pide para no contar lo ajeno como suyo.
   */
  @Get('cursos')
  async cursos(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Query('mios') mios?: string,
  ) {
    const alcance = await this.alcanceDe(tenantId, quien);
    return this.lms.cursos(tenantId, alcanceSoloMio(alcance, pideSoloMios(mios)));
  }

  @Get('cursos/:cursoId')
  async curso(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.lms.curso(tenantId, cursoId, await this.alcanceDe(tenantId, quien));
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cursos')
  async crearCurso(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: { grupoId: string; nombre: string; docenteUsuarioId?: string; materiaId?: string },
  ) {
    // Una dirección con nivel o carrera solo crea cursos en SUS grupos (decisión a, 05-12-2026).
    await exigirGrupoIdEnAlcance(this.prisma, tenantId, quien, body.grupoId);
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
    return this.clase.agregarLiga(cursoId, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Auditar('aula.material.archivo')
  @Post('cursos/:cursoId/materiales/archivo')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_BYTES_ARCHIVO, files: 1 } }))
  @ApiOperation({ summary: 'Sube material con archivo (PDF, imagen, Office…): mismo filtro y cifrado que las entregas' })
  async agregarMaterialArchivo(
    @Param('tenantId') tenantId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { titulo?: string; tareaId?: string },
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ) {
    await this.exigirCurso(tenantId, cursoId, quien);
    return this.clase.agregarArchivo(tenantId, cursoId, body ?? {}, archivo);
  }

  @Auditar('aula.material.descargar')
  @Get('materiales/:materialId/archivo')
  async descargarMaterial(
    @Param('tenantId') tenantId: string,
    @Param('materialId') materialId: string,
    @Usuario() quien: UsuarioActual,
    @Res() res: Response,
  ) {
    const m = await this.clase.materialParaDescarga(tenantId, materialId);
    const alcance = await this.alcanceDe(tenantId, quien);
    if (alcance) {
      const visible = alcance.cursoIds
        ? alcance.cursoIds.includes(m.cursoId)
        : !!m.curso.grupoId && alcance.grupoIds.includes(m.curso.grupoId);
      // La familia no baja el material de una tarea que todavía no abre.
      const ahora = new Date();
      const cerrada =
        !!alcance.alumnoIds &&
        ((!!m.tarea?.abreEn && m.tarea.abreEn > ahora) ||
          !visiblePorUnidad(m, ahora) ||
          (!!m.tarea && !visiblePorUnidad(m.tarea, ahora)));
      if (!visible || cerrada) throw new NotFoundException('Material no encontrado');
    }
    const a = await this.clase.descargar(m);
    res.setHeader('Content-Type', a.tipo);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(a.datos);
  }

  /**
   * De qué alumno es la conversación privada. El alumno, la suya; la familia,
   * la de un hijo; el maestro y dirección, la de un alumno del grupo del curso.
   */
  private async alumnoDelPrivado(tenantId: string, tareaId: string, quien: UsuarioActual, pedido?: string) {
    await this.exigirTarea(tenantId, tareaId, quien);
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId },
      select: { cursoId: true, abreEn: true, unidadId: true, unidad: { select: { publicaEn: true } } },
    });
    const cerrada = (!!tarea?.abreEn && tarea.abreEn > new Date()) || (!!tarea && !visiblePorUnidad(tarea, new Date()));
    if (quien.rol === 'ALUMNO') {
      if (!quien.alumnoId) throw new ForbiddenException('Tu cuenta no está ligada a un alumno.');
      if (cerrada) throw new NotFoundException('Tarea no encontrada');
      return quien.alumnoId;
    }
    if (!pedido) throw new BadRequestException('Indica de qué alumno es la conversación.');
    if (quien.rol === 'TUTOR') {
      const alcance = await this.alcanceDe(tenantId, quien);
      if (!alcance?.alumnoIds?.includes(pedido)) throw new ForbiddenException('Ese alumno no es de tu familia.');
      if (cerrada) throw new NotFoundException('Tarea no encontrada');
      return pedido;
    }
    const alumno = await this.prisma.alumno.findFirst({
      where: {
        id: pedido,
        tenantId,
        // Bloque 3: del curso es quien está inscrito en él (o ya intentó la tarea).
        OR: [...(tarea ? [inscritosEn(tarea.cursoId)] : []), { intentos: { some: { tareaId } } }],
      },
      select: { id: true },
    });
    if (!alumno) throw new NotFoundException('Ese alumno no es de este curso.');
    return alumno.id;
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Auditar('aula.privado.leer')
  @Get('tareas/:tareaId/privados')
  @ApiOperation({ summary: 'Conversación privada maestro–alumno de una tarea (no la ve el resto del grupo)' })
  async privados(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
  ) {
    const a = await this.alumnoDelPrivado(tenantId, tareaId, quien, alumnoId);
    return this.clase.privados(tenantId, tareaId, a);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Auditar('aula.privado.escribir')
  @Post('tareas/:tareaId/privados')
  async comentarPrivado(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { cuerpo?: string; alumnoId?: string },
  ) {
    const a = await this.alumnoDelPrivado(tenantId, tareaId, quien, body?.alumnoId);
    return this.clase.comentarPrivado(tenantId, tareaId, a, quien, body?.cuerpo);
  }

  /**
   * Decisión de Adam, 05-12-2026 (d): los comentarios de una tarea son privados entre el
   * maestro, ese alumno y su familia (`tareas/:id/privados`). El hilo público —que leía todo el
   * grupo y mostraba el nombre de menores y de sus familias— ya no lo ven la familia ni el
   * alumno; lo que ya estaba escrito se conserva y lo lee solo el personal (quien da el curso y
   * la dirección de ese nivel o carrera).
   */
  @Get('tareas/:tareaId/comentarios')
  async comentarios(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    if (quien.rol === 'TUTOR' || quien.rol === 'ALUMNO') throw comentariosPrivados();
    await this.exigirTarea(tenantId, tareaId, quien);
    return this.lms.comentarios(tareaId);
  }

  /** Ya no se escribe en el hilo público de la tarea: se contesta con el porqué, no con un 404. */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Post('tareas/:tareaId/comentarios')
  comentar() {
    throw comentariosPrivados();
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
  async agregarCriterio(
    @Param('tenantId') tenantId: string,
    @Param('rubricaId') rubricaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre: string; maxPuntos: number },
  ) {
    await this.exigirRubrica(tenantId, rubricaId, quien, true);
    return this.lms.agregarCriterio(rubricaId, body.nombre, body.maxPuntos);
  }

  @Get('rubricas/:rubricaId/puntos-maximos')
  async puntosMaximos(
    @Param('tenantId') tenantId: string,
    @Param('rubricaId') rubricaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirRubrica(tenantId, rubricaId, quien);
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
  async crearEvento(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: { titulo: string; inicia: string; termina: string; cursoId?: string },
  ) {
    if (!body.cursoId) {
      if (!['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'].includes(quien.rol)) {
        throw new ForbiddenException('Solo dirección puede crear eventos del plantel (sin curso)');
      }
    } else {
      await this.exigirCurso(tenantId, body.cursoId, quien);
    }
    return this.lms.crearEvento(
      tenantId,
      body.titulo,
      new Date(body.inicia),
      new Date(body.termina),
      body.cursoId,
    );
  }

  /**
   * Quién puede tocar un evento ya creado: el mismo criterio que para crearlo.
   * Uno del plantel (sin materia), solo dirección; uno de una materia, quien
   * la da hoy (o dirección).
   */
  private async exigirEvento(tenantId: string, eventoId: string, quien: UsuarioActual) {
    const ev = await this.lms.eventoDelPlantel(tenantId, eventoId);
    if (!ev.cursoId) {
      if (!['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'].includes(quien.rol)) {
        throw new ForbiddenException(
          'Solo dirección puede cambiar eventos del plantel (sin curso)',
        );
      }
    } else {
      await this.exigirCurso(tenantId, ev.cursoId, quien);
    }
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Auditar('aula.calendario.actualizar')
  @Patch('calendario/:eventoId')
  @ApiOperation({ summary: 'Corrige título u horario de un evento' })
  async actualizarEvento(
    @Param('tenantId') tenantId: string,
    @Param('eventoId') eventoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { titulo?: string; inicia?: string; termina?: string },
  ) {
    await this.exigirEvento(tenantId, eventoId, quien);
    return this.lms.actualizarEvento(tenantId, eventoId, {
      titulo: body.titulo,
      inicia: body.inicia ? new Date(body.inicia) : undefined,
      termina: body.termina ? new Date(body.termina) : undefined,
    });
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Auditar('aula.calendario.borrar')
  @Delete('calendario/:eventoId')
  @ApiOperation({ summary: 'Quita un evento del calendario' })
  async borrarEvento(
    @Param('tenantId') tenantId: string,
    @Param('eventoId') eventoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirEvento(tenantId, eventoId, quien);
    return this.lms.borrarEvento(tenantId, eventoId);
  }

  /**
   * Días sin clases. Se leen en `GET /inasistencia/calendario`; aquí solo se
   * dan de alta y de baja, y solo dirección: esta tabla decide qué día cuenta
   * como falta para el aviso a las familias.
   */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.calendario.no-laborable.crear')
  @Post('calendario-no-laborables')
  @ApiOperation({ summary: 'Marca un día como no laborable' })
  crearDiaNoLaborable(
    @Param('tenantId') tenantId: string,
    @Body() body: { fecha: string; tipo: string; motivo?: string; nivel?: string | null },
  ) {
    return this.lms.crearDiaNoLaborable(tenantId, body ?? ({} as never));
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.calendario.no-laborable.borrar')
  @Delete('calendario-no-laborables/:diaId')
  @ApiOperation({ summary: 'Devuelve un día al calendario de clases' })
  borrarDiaNoLaborable(@Param('tenantId') tenantId: string, @Param('diaId') diaId: string) {
    return this.lms.borrarDiaNoLaborable(tenantId, diaId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Post('tareas/:tareaId/entregas')
  async entregar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { alumnoId: string },
  ) {
    const cursoId = await this.exigirTarea(tenantId, tareaId, quien);
    // CUENTAS-F1 — el alumno solo entrega lo suyo, diga lo que diga el cuerpo.
    if (quien.rol === 'ALUMNO') {
      if (!quien.alumnoId || (body?.alumnoId && body.alumnoId !== quien.alumnoId)) {
        throw new ForbiddenException('Solo puedes entregar tus propias tareas');
      }
      return this.lms.entregar(tareaId, quien.alumnoId, { usuarioId: quien.id, rol: quien.rol });
    }
    if (quien.rol === 'DOCENTE') {
      const alumno = await this.prisma.alumno.findFirst({
        where: {
          id: body.alumnoId,
          tenantId,
          ...inscritosEn(cursoId),
        },
        select: { id: true },
      });
      if (!alumno) {
        throw new ForbiddenException('Ese alumno no pertenece al curso de la tarea');
      }
    }
    return this.lms.entregar(tareaId, body.alumnoId, {
      usuarioId: quien.id,
      rol: quien.rol,
    });
  }

  // ── T1-CALIFICAR ────────────────────────────────────────────────────────

  /**
   * Quién entregó, cuándo, quién no, y qué nota tiene cada uno.
   *
   * **El TUTOR no entra aquí**, aunque entre al resto del aula: esto es la
   * lista nominal del grupo con sus calificaciones, y un padre solo tiene que
   * ver a su hijo. Lo suyo viaja por el portal de familia.
   */
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Get('tareas/:tareaId/entregas')
  @ApiOperation({
    summary: 'La matrícula del grupo cruzada con las entregas: quién entregó y quién no.',
  })
  async entregas(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.exigirTareaCalificable(tenantId, tareaId, quien);
    return this.lms.entregasDeTarea(tenantId, tareaId);
  }

  /**
   * Poner la nota y escribir la retroalimentación.
   *
   * La ruta que faltaba desde el principio: `Entrega.calificacion` existía y
   * no había un solo endpoint que la escribiera.
   *
   * `observacion` es **privada del alumno**, al revés que el comentario de la
   * tarea, que es público del grupo (`POST /tareas/:id/comentarios`). No son
   * dos formas de decir lo mismo.
   */
  @Auditar('aula.calificar-entrega')
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Patch('tareas/:tareaId/entregas/:entregaId')
  @ApiOperation({ summary: 'Califica una entrega y le escribe retroalimentación al alumno.' })
  async calificarEntrega(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('entregaId') entregaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { calificacion?: number | null; observacion?: string | null },
  ) {
    await this.exigirTareaCalificable(tenantId, tareaId, quien);
    return this.lms.calificarEntrega(tenantId, tareaId, entregaId, quien, {
      // `undefined` es «no lo toques»; `null` es «bórralo». Se distinguen a
      // propósito: sin esto, guardar solo la nota borraría el texto.
      ...('calificacion' in body ? { calificacion: body.calificacion } : {}),
      ...('observacion' in body ? { observacion: body.observacion } : {}),
    });
  }

  /**
   * Cuelga una rúbrica de una tarea que ya existe, o se la quita con `null`.
   *
   * `POST /cursos/:id/tareas` ya aceptaba `rubricaId`, pero la rúbrica casi
   * nunca está escrita cuando se publica la tarea. Sin esta ruta, las cuatro
   * de rúbricas no llegaban a ninguna parte.
   */
  @Auditar('aula.fijar-rubrica-tarea')
  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN')
  @Patch('tareas/:tareaId/rubrica')
  @ApiOperation({ summary: 'Asocia (o desasocia) una rúbrica a una tarea existente.' })
  async fijarRubrica(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { rubricaId: string | null },
  ) {
    await this.exigirTareaCalificable(tenantId, tareaId, quien);
    if (body.rubricaId) await this.exigirRubrica(tenantId, body.rubricaId, quien);
    return this.lms.fijarRubricaDeTarea(tenantId, tareaId, body.rubricaId ?? null);
  }
}
