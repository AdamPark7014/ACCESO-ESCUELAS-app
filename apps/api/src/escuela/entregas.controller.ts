import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { MAX_ARCHIVOS_POR_INTENTO, MAX_BYTES_ARCHIVO } from './dominio/intento';
import { EntregasService, type ArchivoSubido } from './entregas.service';
import { PuedeEnviarGuard } from './puede-enviar.guard';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/** Fase 2 — entregas reales con archivo. */
@ApiTags('entregas')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class EntregasController {
  constructor(private readonly entregas: EntregasService) {}

  @Roles('ALUMNO', 'TUTOR')
  @Auditar('aula.intento.enviar')
  @Post('tareas/:tareaId/intentos')
  @UseGuards(PuedeEnviarGuard)
  @UseInterceptors(
    FilesInterceptor('archivos', MAX_ARCHIVOS_POR_INTENTO, {
      limits: { fileSize: MAX_BYTES_ARCHIVO, files: MAX_ARCHIVOS_POR_INTENTO },
    }),
  )
  @ApiOperation({ summary: 'Manda un intento (archivos y/o texto); devuelve el recibo' })
  enviar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { texto?: string },
    @Query('alumnoId') alumnoId: string | undefined,
    @UploadedFiles() archivos: ArchivoSubido[] = [],
  ) {
    // El alumno es el de la consulta: el mismo que revisó el guard antes de leer el cuerpo.
    return this.entregas.enviar(
      tenantId,
      quien,
      tareaId,
      { alumnoId: alumnoId ? String(alumnoId) : undefined, texto: body?.texto },
      archivos ?? [],
    );
  }

  @Roles('ALUMNO', 'TUTOR', 'DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('tareas/:tareaId/intentos')
  @ApiOperation({
    summary: 'Intentos de un alumno en una tarea, con su prórroga y si puede mandar otro',
  })
  listar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
  ) {
    return this.entregas.listar(tenantId, quien, tareaId, alumnoId);
  }

  @Roles('ALUMNO', 'TUTOR', 'DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.archivo.descargar')
  @Get('archivos-entrega/:archivoId')
  @ApiOperation({ summary: 'Descarga un archivo de una entrega (se descifra al vuelo)' })
  async descargar(
    @Param('tenantId') tenantId: string,
    @Param('archivoId') archivoId: string,
    @Usuario() quien: UsuarioActual,
    @Res() res: Response,
  ) {
    const a = await this.entregas.descargar(tenantId, quien, archivoId);
    res.setHeader('Content-Type', a.tipo);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(a.datos);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.notas.publicar')
  @Post('tareas/:tareaId/notas/publicar')
  @ApiOperation({ summary: 'Publica las notas en borrador de la tarea: el alumno y su familia ya las ven' })
  publicarNotas(@Param('tenantId') tenantId: string, @Param('tareaId') tareaId: string, @Usuario() quien: UsuarioActual) {
    return this.entregas.publicarNotas(tenantId, quien, tareaId);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.intento.calificar')
  @Patch('intentos/:intentoId')
  @ApiOperation({ summary: 'Califica, comenta o devuelve un intento' })
  calificar(
    @Param('tenantId') tenantId: string,
    @Param('intentoId') intentoId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      calificacion?: number | string | null;
      observacion?: string | null;
      devolver?: boolean;
    },
  ) {
    return this.entregas.calificar(tenantId, quien, intentoId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.tarea.prorroga')
  @Put('tareas/:tareaId/excepciones/:alumnoId')
  @ApiOperation({ summary: 'Da una prórroga o intentos extra a un alumno' })
  fijarExcepcion(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { venceEn?: string | null; intentosExtra?: number; motivo?: string },
  ) {
    return this.entregas.fijarExcepcion(tenantId, quien, tareaId, alumnoId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.tarea.prorroga-quitar')
  @Delete('tareas/:tareaId/excepciones/:alumnoId')
  quitarExcepcion(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.entregas.quitarExcepcion(tenantId, quien, tareaId, alumnoId);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.tarea.reglas')
  @Patch('tareas/:tareaId/reglas')
  @ApiOperation({ summary: 'Fechas, intentos, puntos y qué intento cuenta' })
  fijarReglas(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: Record<string, never>,
  ) {
    return this.entregas.fijarReglas(tenantId, quien, tareaId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.rubrica.nivel')
  @Post('rubricas/:rubricaId/criterios/:criterioId/niveles')
  @ApiOperation({ summary: 'Agrega un nivel de desempeño a un criterio' })
  agregarNivel(
    @Param('tenantId') tenantId: string,
    @Param('rubricaId') rubricaId: string,
    @Param('criterioId') criterioId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string; puntos?: number; descripcion?: string; orden?: number },
  ) {
    return this.entregas.agregarNivel(tenantId, quien, rubricaId, criterioId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('aula.intento.rubrica')
  @Put('intentos/:intentoId/rubrica')
  @ApiOperation({ summary: 'Califica un intento criterio por criterio con la rúbrica de la tarea' })
  calificarConRubrica(
    @Param('tenantId') tenantId: string,
    @Param('intentoId') intentoId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      criterios?: Array<{ criterioId: string; nivelId: string; comentario?: string | null }>;
    },
  ) {
    return this.entregas.calificarIntentoConRubrica(tenantId, quien, intentoId, body ?? {});
  }
}
