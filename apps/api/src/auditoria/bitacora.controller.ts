import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BitacoraService } from './bitacora.service';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ConsultarBitacoraDto } from './dto/consultar-bitacora.dto';
import { Ambito } from '../auth/decoradores/ambito.decorator';

@ApiTags('bitácora')
@ApiBearerAuth('jwt')
@Roles('ADMIN')
@Ambito('gobierno')
@Controller('bitacora')
export class BitacoraController {
  constructor(private readonly bitacora: BitacoraService) {}

  @Get()
  @ApiOperation({ summary: 'Quién hizo qué. Un ADMIN solo ve lo de su tenant.' })
  consultar(@Usuario() usuario: UsuarioActual, @Query() q: ConsultarBitacoraDto) {
    return this.bitacora.consultar({
      // Un ADMIN queda encerrado en su tenant lo pida o no; el SUPER_ADMIN
      // ve todo si no filtra.
      tenantId: usuario.rol === 'SUPER_ADMIN' ? q.tenantId : usuario.tenantId,
      usuarioId: q.usuarioId,
      accion: q.accion,
      soloFallos: q.soloFallos,
      desde: q.desde ? new Date(q.desde) : undefined,
      hasta: q.hasta ? new Date(q.hasta) : undefined,
      pagina: q.pagina,
      porPagina: q.porPagina,
    });
  }
}
