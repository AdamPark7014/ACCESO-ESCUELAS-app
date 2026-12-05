import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AlcancesService } from './alcances.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';

@ApiTags('alcances')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
@Ambito('academico', 'control-escolar')
@Controller('tenants/:tenantId/alcances')
export class AlcancesController {
  constructor(private readonly alcances: AlcancesService) {}

  @Get()
  @ApiOperation({ summary: 'Coordinadores de nivel y titulares de grupo vigentes' })
  listar(@Param('tenantId') tenantId: string, @Query('todas') todas?: string) {
    return this.alcances.listar(tenantId, todas === '1');
  }

  @Auditar('alcance.asignar')
  @Post()
  @ApiOperation({ summary:
      'Da un papel con alcance: coordinador de nivel o de carrera, titular de grupo; a una dirección, el nivel o carrera que ve (solo administración y rectoría)' })
  asignar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @Body()
    body: {
      usuarioId?: string;
      papel?: string;
      nivel?: string;
      grupoId?: string;
      programaId?: string;
      hasta?: string;
    },
  ) {
    return this.alcances.asignar(tenantId, body ?? {}, quien.id, quien);
  }

  @Auditar('alcance.terminar')
  @Delete(':id')
  @ApiOperation({ summary: 'Termina una asignación hoy (no la borra)' })
  terminar(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.alcances.terminar(tenantId, id, quien);
  }
}
