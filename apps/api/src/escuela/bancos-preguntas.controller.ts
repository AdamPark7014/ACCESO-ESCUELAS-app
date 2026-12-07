import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { BancosPreguntasService } from './bancos-preguntas.service';
import type { PreguntaEntrada } from './cuestionarios.service';

/** Bancos de preguntas para sortear exámenes distintos por alumno. */
@ApiTags('bancos-preguntas')
@ApiBearerAuth('jwt')
@Ambito('academico')
@Roles('DOCENTE', 'ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Controller('tenants/:tenantId/bancos-preguntas')
export class BancosPreguntasController {
  constructor(private readonly bancos: BancosPreguntasService) {}

  @Get()
  @ApiOperation({ summary: 'Mis bancos y los compartidos del plantel' })
  listar(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.bancos.listar(tenantId, quien);
  }

  @Post()
  @Auditar('banco.crear')
  crear(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string; materiaId?: string | null; compartido?: boolean },
  ) {
    return this.bancos.crear(tenantId, quien, body ?? {});
  }

  @Get(':bancoId')
  ver(@Param('tenantId') tenantId: string, @Param('bancoId') bancoId: string, @Usuario() quien: UsuarioActual) {
    return this.bancos.ver(tenantId, quien, bancoId);
  }

  @Patch(':bancoId')
  @Auditar('banco.cambiar')
  cambiar(
    @Param('tenantId') tenantId: string,
    @Param('bancoId') bancoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: { nombre?: string; materiaId?: string | null; compartido?: boolean },
  ) {
    return this.bancos.cambiar(tenantId, quien, bancoId, body ?? {});
  }

  @Delete(':bancoId')
  @Auditar('banco.borrar')
  borrar(@Param('tenantId') tenantId: string, @Param('bancoId') bancoId: string, @Usuario() quien: UsuarioActual) {
    return this.bancos.borrar(tenantId, quien, bancoId);
  }

  @Post(':bancoId/preguntas')
  @Auditar('banco.pregunta.agregar')
  agregarPregunta(
    @Param('tenantId') tenantId: string,
    @Param('bancoId') bancoId: string,
    @Usuario() quien: UsuarioActual,
    @Body() body: PreguntaEntrada & { tema?: string | null; dificultad?: string },
  ) {
    return this.bancos.agregarPregunta(tenantId, quien, bancoId, body ?? {});
  }

  @Delete(':bancoId/preguntas/:preguntaId')
  @Auditar('banco.pregunta.borrar')
  borrarPregunta(
    @Param('tenantId') tenantId: string,
    @Param('bancoId') bancoId: string,
    @Param('preguntaId') preguntaId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.bancos.borrarPregunta(tenantId, quien, bancoId, preguntaId);
  }
}
