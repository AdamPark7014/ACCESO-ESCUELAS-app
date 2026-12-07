import { Body, Controller, Get, HttpCode, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthModule } from '../auth/auth.module';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ConsolaService, type AltaEscuela } from './consola.service';

/** Consola central de la plataforma: todas las escuelas. Solo SUPER_ADMIN. */
@ApiTags('consola')
@Roles('SUPER_ADMIN')
@Controller('consola')
export class ConsolaController {
  constructor(private readonly consola: ConsolaService) {}

  @Get('escuelas')
  @ApiOperation({ summary: 'Todas las escuelas con alumnos, cobranza del mes y cuentas de cobro' })
  escuelas(@Usuario() u: UsuarioActual) {
    return this.consola.escuelas(u);
  }

  @Get('escuelas/:id')
  escuela(@Usuario() u: UsuarioActual, @Param('id') id: string) {
    return this.consola.escuela(u, id);
  }

  @Post('escuelas')
  @ApiOperation({ summary: 'Alta completa: escuela, ciclo, cuota, comisión y su administrador' })
  alta(@Usuario() u: UsuarioActual, @Body() b: AltaEscuela) {
    return this.consola.alta(u, b ?? {});
  }

  @Post('escuelas/vista-previa')
  @HttpCode(200)
  @ApiOperation({ summary: 'Lo que crearía el alta con esta plantilla (conteos y lista), sin escribir nada' })
  vistaPrevia(@Usuario() u: UsuarioActual, @Body() b: AltaEscuela) {
    return this.consola.vistaPrevia(u, b ?? {});
  }

  @Patch('escuelas/:id')
  editar(@Usuario() u: UsuarioActual, @Param('id') id: string, @Body() b: Record<string, never>) {
    return this.consola.editar(u, id, b ?? {});
  }

  @Post('escuelas/:id/usuarios/:usuarioId/invitar')
  reinvitar(
    @Usuario() u: UsuarioActual,
    @Param('id') id: string,
    @Param('usuarioId') usuarioId: string,
  ) {
    return this.consola.reinvitar(u, id, usuarioId);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ConsolaController],
  providers: [ConsolaService],
})
export class ConsolaModule {}
