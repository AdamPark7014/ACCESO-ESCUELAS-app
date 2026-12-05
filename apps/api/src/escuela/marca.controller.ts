import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { ActualizarMarcaDto } from './dto/actualizar-marca.dto';
import { MarcaService } from './marca.service';
import { AMBITOS } from '@escuela/dominio';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';

/**
 * Marca del colegio (white-label).
 *
 * Lectura abierta a cualquier rol del plantel: la interfaz la necesita para
 * pintarse, y un recepcionista o un tutor ven la misma portada que el
 * director. No hay nada personal aquí — es el logo y el color de la escuela.
 *
 * Escritura solo ADMIN/DIRECTOR y auditada: cambiar el logo de un plantel es
 * la clase de acción que alguien va a querer rastrear cuando el panel
 * amanezca con el escudo equivocado.
 */
@ApiTags('escuela')
@ApiBearerAuth('jwt')
@Ambito('gobierno')
@Controller('tenants/:tenantId/marca')
export class MarcaController {
  constructor(private readonly marca: MarcaService) {}

  @Roles('ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION', 'TUTOR', 'ALUMNO', 'SUPER_ADMIN')
  @Ambito(...AMBITOS)
  @Get()
  @ApiOperation({ summary: 'Colores, logo y nombre corto del plantel' })
  leer(@Param('tenantId') tenantId: string) {
    return this.marca.leer(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Auditar('marca.actualizar')
  @Patch()
  @ApiOperation({
    summary: 'Cambia la marca del plantel; cadena vacía o null limpia el campo',
  })
  actualizar(
    @Param('tenantId') tenantId: string,
    @Body() body: ActualizarMarcaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.marca.actualizar(tenantId, body, quien);
  }
}
