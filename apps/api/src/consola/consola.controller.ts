import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthModule } from '../auth/auth.module';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ConsolaService, type AltaEscuela } from './consola.service';

/** Consola central de Zynora: todas las escuelas. Solo SUPER_ADMIN. */
@ApiTags('consola')
@Roles('SUPER_ADMIN')
@Ambito('gobierno')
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
