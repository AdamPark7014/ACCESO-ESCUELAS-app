import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsuariosService } from './usuarios.service';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { RestablecerPasswordDto } from './dto/password.dto';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { Ambito } from '../auth/decoradores/ambito.decorator';

// El TenantGuard global ya compara este :tenantId contra el del token.
@ApiTags('usuarios')
@ApiBearerAuth('jwt')
@Roles('ADMIN')
@Ambito('gobierno')
@Controller('tenants/:tenantId/usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  listar(@Param('tenantId') tenantId: string) {
    return this.usuarios.listar(tenantId);
  }

  @Auditar('usuarios.crear')
  @Post()
  @ApiOperation({ summary: 'Alta de usuario del panel (no de HCT)' })
  crear(
    @Usuario() quien: UsuarioActual,
    @Param('tenantId') tenantId: string,
    @Body() dto: CrearUsuarioDto,
  ) {
    return this.usuarios.crear(quien, tenantId, dto);
  }

  @Auditar('usuarios.actualizar')
  @Patch(':id')
  @ApiOperation({ summary: 'Cambia nombre, rol o estado' })
  actualizar(
    @Usuario() quien: UsuarioActual,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: ActualizarUsuarioDto,
  ) {
    return this.usuarios.actualizar(quien, tenantId, id, dto);
  }

  @Auditar('usuarios.desactivar')
  @Delete(':id')
  @ApiOperation({ summary: 'Desactiva (no borra: la bitácora no puede quedar con huecos)' })
  desactivar(
    @Usuario() quien: UsuarioActual,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
  ) {
    return this.usuarios.desactivar(quien, tenantId, id);
  }

  @Auditar('usuarios.restablecer-password')
  @Post(':id/password')
  @ApiOperation({ summary: 'Restablece la contraseña de otro usuario' })
  restablecer(
    @Usuario() quien: UsuarioActual,
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: RestablecerPasswordDto,
  ) {
    return this.usuarios.restablecerPassword(quien, tenantId, id, dto.passwordNueva);
  }
}
