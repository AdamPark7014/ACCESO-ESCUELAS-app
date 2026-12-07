import { Body, Controller, Get, Param, Patch, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AutoriaService } from './autoria.service';

const PERSONAL = ['DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN'] as const;

/**
 * Tanda 3 (07-12-2026) — IA honesta en tareas. El alumno escribe con historial, declara cómo usó la IA, puede
 * hablar con un tutor socrático si la regla lo permite y contesta la defensa oral en audio si el maestro se lo pide.
 * El maestro ve cómo se escribió (sin porcentajes) y propone la defensa.
 */
@ApiTags('aula')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId/tareas/:tareaId')
export class AutoriaController {
  constructor(private readonly autoria: AutoriaService) {}

  /* ── Alumno ── */

  @Roles('ALUMNO')
  @Get('redaccion')
  @ApiOperation({ summary: 'Mi borrador, mi declaración y la regla de IA de la tarea' })
  miRedaccion(@Param('tenantId') tenantId: string, @Param('tareaId') tareaId: string, @Usuario() quien: UsuarioActual) {
    return this.autoria.miRedaccion(tenantId, tareaId, quien);
  }

  @Roles('ALUMNO')
  @Post('redaccion/instantaneas')
  @ApiOperation({ summary: 'Guarda una foto del texto mientras el alumno escribe' })
  instantanea(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { texto?: string; tecleados?: number; pegados?: number; pegado?: string | null },
  ) {
    return this.autoria.guardarInstantanea(tenantId, tareaId, quien, body ?? {});
  }

  @Roles('ALUMNO')
  @Put('redaccion/declaracion')
  declarar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { declaracion?: string | null },
  ) {
    return this.autoria.declarar(tenantId, tareaId, quien, body?.declaracion ?? null);
  }

  @Roles('ALUMNO')
  @Get('tutor')
  miTutor(@Param('tenantId') tenantId: string, @Param('tareaId') tareaId: string, @Usuario() quien: UsuarioActual) {
    return this.autoria.miTutor(tenantId, tareaId, quien);
  }

  @Roles('ALUMNO')
  @Post('tutor')
  @ApiOperation({ summary: 'Pregunta al tutor socrático (solo si la regla de IA lo permite)' })
  preguntar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { pregunta?: string },
  ) {
    return this.autoria.preguntarTutor(tenantId, tareaId, quien, body?.pregunta);
  }

  @Roles('ALUMNO')
  @Get('defensa/mia')
  miDefensa(@Param('tenantId') tenantId: string, @Param('tareaId') tareaId: string, @Usuario() quien: UsuarioActual) {
    return this.autoria.miDefensa(tenantId, tareaId, quien);
  }

  @Roles('ALUMNO')
  @Auditar('aula.defensa.responder')
  @Post('defensa/audio')
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  responder(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @UploadedFile() audio?: { buffer: Buffer; mimetype?: string; size?: number },
  ) {
    return this.autoria.responderDefensa(tenantId, tareaId, quien, audio);
  }

  /* ── Maestro ── */

  @Roles(...PERSONAL)
  @Auditar('aula.tarea.nivel-ia')
  @Patch('nivel-ia')
  @ApiOperation({ summary: 'Regla de IA de la tarea: SIN_IA, IDEAS, EDICION, LIBRE o null' })
  nivel(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nivelIA?: string | null },
  ) {
    return this.autoria.fijarNivel(tenantId, tareaId, quien, body?.nivelIA ?? null);
  }

  @Roles(...PERSONAL)
  @Get('autoria/:alumnoId')
  @ApiOperation({ summary: 'Cómo se escribió la entrega: sesiones, pegados, declaración y defensa. Sin porcentajes.' })
  panel(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.autoria.panel(tenantId, tareaId, alumnoId, quien);
  }

  @Roles(...PERSONAL)
  @Get('autoria/:alumnoId/reproduccion')
  reproduccion(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.autoria.reproduccion(tenantId, tareaId, alumnoId, quien);
  }

  @Roles(...PERSONAL)
  @Get('autoria/:alumnoId/tutor')
  tutorDelAlumno(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.autoria.conversacionTutor(tenantId, tareaId, alumnoId, quien);
  }

  @Roles(...PERSONAL)
  @Auditar('aula.defensa.proponer')
  @Post('autoria/:alumnoId/defensa')
  @ApiOperation({ summary: 'Propone 3 preguntas de defensa oral sobre lo entregado' })
  proponer(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.autoria.proponerDefensa(tenantId, tareaId, alumnoId, quien);
  }

  @Roles(...PERSONAL)
  @Auditar('aula.defensa.editar')
  @Patch('autoria/:alumnoId/defensa')
  editarDefensa(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { preguntas?: unknown; estado?: string; nota?: string | null },
  ) {
    return this.autoria.actualizarDefensa(tenantId, tareaId, alumnoId, quien, body ?? {});
  }

  @Roles(...PERSONAL)
  @Get('autoria/:alumnoId/defensa/audio')
  async audio(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Res() res: Response,
  ) {
    const a = await this.autoria.audioDeDefensa(tenantId, tareaId, alumnoId, quien);
    res.setHeader('Content-Type', a.tipo);
    res.setHeader('Content-Disposition', 'inline; filename="defensa-oral"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(a.datos);
  }
}
