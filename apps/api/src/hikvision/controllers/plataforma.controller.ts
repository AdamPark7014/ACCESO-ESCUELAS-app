import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { ActualizarSentidoPuertaDto } from '../dto/actualizar-sentido-puerta.dto';
import { EventosService } from '../services/eventos.service';
import { HctService } from '../services/hct.service';
import { SincronizacionService } from '../services/sincronizacion.service';
import { PrismaService } from '../../prisma/prisma.service';
import { evaluarSaludPuertas } from '../../escuela/dominio/salud-puertas';
import { Ambito } from '../../auth/decoradores/ambito.decorator';

@ApiTags('plataforma')
@ApiBearerAuth('jwt')
@Ambito('acceso')
@Controller('plataforma')
export class PlataformaController {
  constructor(
    private readonly hct: HctService,
    private readonly sync: SincronizacionService,
    private readonly prisma: PrismaService,
    @Optional() private readonly eventos?: EventosService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'SUPER_ADMIN')
  @Get('conexion')
  @ApiOperation({ summary: 'Autentica contra HCT y devuelve el areaDomain asignado' })
  async conexion() {
    return { ...(await this.hct.diagnostico()), lectores: this.eventos?.estado() ?? null };
  }

  @Roles('ADMIN', 'DIRECTOR')
  @Get('paquete')
  @ApiOperation({ summary: 'Cuotas de licencia contratadas vs consumidas' })
  paquete() {
    return this.hct.api.paqueteDeServicio();
  }

  // DOCENTE fuera: inventario de puertas es la misma fuga que accesos/eventos.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get('sitios')
  @ApiOperation({ summary: 'Inventario local de sitios y puertas (no pega a Hikvision)' })
  sitios(@Usuario() quien: UsuarioActual) {
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para listar sitios');
    }
    return this.prisma.sitio.findMany({
      where: { tenantId: quien.tenantId },
      include: { puertas: true },
      orderBy: { nombre: 'asc' },
    });
  }

  // RECEPCION está en la caseta, que es literalmente la entrada del
  // colegio: ver quién pasa es su trabajo. Hasta ahora un maestro de
  // aula veía más que quien está en la puerta.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get('salud-puertas')
  @ApiOperation({
    summary: 'Qué lectores llevan rato mudos mientras el plantel sí registra pasos',
  })
  async saludPuertas(@Usuario() quien: UsuarioActual) {
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para revisar puertas');
    }
    // Un lector muerto y un día sin faltas se ven igual en la asistencia.
    // El último evento por puerta es lo único que tenemos: la nube no nos da
    // un latido por dispositivo.
    const puertas = await this.prisma.puerta.findMany({
      where: { sitio: { tenantId: quien.tenantId } },
      select: {
        id: true,
        nombre: true,
        sitioId: true,
        eventos: {
          select: { ocurrioEn: true },
          orderBy: { ocurrioEn: 'desc' },
          take: 1,
        },
      },
    });

    return evaluarSaludPuertas({
      ahora: new Date(),
      puertas: puertas.map((p) => ({
        puertaId: p.id,
        nombre: p.nombre,
        sitioId: p.sitioId,
        ultimoEventoEn: p.eventos[0]?.ocurrioEn ?? null,
      })),
    });
  }

  // El TenantGuard global compara este :tenantId contra el del token.
  @Auditar('plataforma.sincronizar')
  @Roles('ADMIN', 'DIRECTOR')
  @Post('sitios/:tenantId/sincronizar')
  @ApiOperation({ summary: 'Trae áreas y puertas de HCT y las espeja en la BD' })
  sincronizar(@Param('tenantId') tenantId: string) {
    return this.sync.sincronizarTenant(tenantId);
  }

  /** Config local: HCT no reporta si la puerta es entrada o salida. */
  @Auditar('plataforma.puerta.sentido')
  @Roles('ADMIN', 'DIRECTOR')
  @Patch('puertas/:puertaId')
  @ApiOperation({ summary: 'Marca una puerta local como ENTRADA o SALIDA (no pega a HCT)' })
  async actualizarSentido(
    @Param('puertaId') puertaId: string,
    @Body() dto: ActualizarSentidoPuertaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    const existe = await this.prisma.puerta.findUnique({
      where: { id: puertaId },
      include: { sitio: true },
    });
    if (!existe) throw new NotFoundException('Puerta no encontrada');
    if (quien.tenantId && existe.sitio.tenantId !== quien.tenantId) {
      throw new ForbiddenException('La puerta no pertenece a tu colegio');
    }
    return this.prisma.puerta.update({
      where: { id: puertaId },
      data: { sentido: dto.sentido },
    });
  }
}
