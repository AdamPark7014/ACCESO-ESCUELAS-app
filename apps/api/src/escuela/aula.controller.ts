import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { LmsService } from './lms.service';

const STAFF_AULA = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN'] as const;
const LECTURA_AULA = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN'] as const;
const COMENTAR = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'TUTOR', 'SUPER_ADMIN'] as const;

/**
 * Aula / LMS. Separado de EscuelaController para poder incluir TUTOR en lectura
 * y comentarios sin abrir el resto de rutas escolares a padres.
 */
@ApiTags('aula')
@ApiBearerAuth('jwt')
@Roles(...LECTURA_AULA)
@Controller('tenants/:tenantId')
export class AulaController {
  constructor(
    private readonly lms: LmsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('grupos')
  grupos(@Param('tenantId') tenantId: string) {
    return this.lms.grupos(tenantId);
  }

  @Get('cursos')
  cursos(@Param('tenantId') tenantId: string) {
    return this.lms.cursos(tenantId);
  }

  @Get('cursos/:cursoId')
  curso(@Param('tenantId') tenantId: string, @Param('cursoId') cursoId: string) {
    return this.lms.curso(tenantId, cursoId);
  }

  @Roles(...STAFF_AULA)
  @Post('cursos')
  crearCurso(
    @Param('tenantId') tenantId: string,
    @Body() body: { grupoId: string; nombre: string; docenteUsuarioId?: string },
  ) {
    return this.lms.crearCurso(tenantId, body.grupoId, body.nombre, body.docenteUsuarioId);
  }

  @Roles(...STAFF_AULA)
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

  @Roles(...STAFF_AULA)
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

  @Roles(...COMENTAR)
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
        // Permite que F2 pase autorUsuarioId del request si el tutor también es Usuario.
        autorUsuarioId: body.autorUsuarioId ?? quien.id,
      });
    }
    return this.lms.comentar(tareaId, body.cuerpo, {
      autorUsuarioId: body.autorUsuarioId ?? quien.id,
    });
  }

  @Roles(...STAFF_AULA)
  @Get('rubricas')
  rubricas(
    @Param('tenantId') tenantId: string,
    @Query('cursoId') cursoId?: string,
  ) {
    return this.lms.rubricas(tenantId, cursoId);
  }

  @Roles(...STAFF_AULA)
  @Post('rubricas')
  crearRubrica(
    @Param('tenantId') tenantId: string,
    @Body() body: { nombre: string; cursoId?: string },
  ) {
    return this.lms.crearRubrica(tenantId, body.nombre, body.cursoId);
  }

  @Roles(...STAFF_AULA)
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
  calendario(
    @Param('tenantId') tenantId: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.lms.eventosCalendario(
      tenantId,
      desde ? new Date(desde) : undefined,
      hasta ? new Date(hasta) : undefined,
    );
  }

  @Roles(...STAFF_AULA)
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
