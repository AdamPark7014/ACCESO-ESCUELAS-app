import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { CuestionariosService } from './cuestionarios.service';
import type { Respuesta } from './dominio/cuestionario';
import { Ambito } from '../auth/decoradores/ambito.decorator';

/** Cuestionarios que se califican solos. */
@ApiTags('cuestionarios')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Controller('tenants/:tenantId')
export class CuestionariosController {
  constructor(private readonly cuestionarios: CuestionariosService) {}

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('cuestionario.configurar')
  @Put('tareas/:tareaId/cuestionario')
  @ApiOperation({
    summary: 'Convierte la tarea en cuestionario: tiempo, mezclar y cuándo ver respuestas',
  })
  configurar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { minutos?: number | null; mezclar?: boolean; mostrarRespuestas?: string },
  ) {
    return this.cuestionarios.configurar(tenantId, quien, tareaId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('tareas/:tareaId/cuestionario')
  @ApiOperation({ summary: 'El cuestionario completo con respuestas correctas (docente)' })
  ver(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.cuestionarios.verComoDocente(tenantId, quien, tareaId);
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('cuestionario.pregunta.agregar')
  @Post('tareas/:tareaId/cuestionario/preguntas')
  agregarPregunta(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      tipo?: string;
      enunciado?: string;
      puntos?: number;
      opciones?: Array<{ id: string; texto: string }>;
      correcta?: unknown;
      orden?: number;
    },
  ) {
    return this.cuestionarios.agregarPregunta(tenantId, quien, tareaId, body ?? {});
  }

  @Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('cuestionario.pregunta.borrar')
  @Delete('tareas/:tareaId/cuestionario/preguntas/:preguntaId')
  borrarPregunta(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Param('preguntaId') preguntaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.cuestionarios.borrarPregunta(tenantId, quien, tareaId, preguntaId);
  }

  @Roles('ALUMNO')
  @Post('tareas/:tareaId/cuestionario/intentos')
  @ApiOperation({ summary: 'Abre (o retoma) un intento y devuelve las preguntas sin respuestas' })
  iniciar(
    @Param('tenantId') tenantId: string,
    @Param('tareaId') tareaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.cuestionarios.iniciar(tenantId, quien, tareaId);
  }

  @Roles('ALUMNO')
  @Auditar('cuestionario.enviar')
  @Post('cuestionario-intentos/:intentoId/enviar')
  @ApiOperation({ summary: 'Envía las respuestas; se califica al momento y llega el recibo' })
  enviar(
    @Param('tenantId') tenantId: string,
    @Param('intentoId') intentoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { respuestas?: Record<string, Respuesta> },
  ) {
    return this.cuestionarios.enviar(tenantId, quien, intentoId, body?.respuestas ?? {});
  }

  @Roles('ALUMNO', 'TUTOR', 'DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Get('cuestionario-intentos/:intentoId')
  @ApiOperation({ summary: 'Lo contestado y, según la política, lo correcto' })
  resultado(
    @Param('tenantId') tenantId: string,
    @Param('intentoId') intentoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.cuestionarios.resultado(tenantId, quien, intentoId);
  }
}
