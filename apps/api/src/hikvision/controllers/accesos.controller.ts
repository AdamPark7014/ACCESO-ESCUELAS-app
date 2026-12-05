import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { HctService } from '../services/hct.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AbrirPuertaDto } from '../dto/abrir-puerta.dto';
import { ConsultarRegistrosDto } from '../dto/consultar-registros.dto';
import { Ambito } from '../../auth/decoradores/ambito.decorator';
import { alcanceParaListar, dondeAlumno } from '../../escuela/alcance-direccion';
import { vistaDeContactos } from '../../escuela/dominio/padron-visible';

@ApiTags('accesos')
@ApiBearerAuth('jwt')
@Ambito('acceso')
@Controller('accesos')
export class AccesosController {
  constructor(
    private readonly hct: HctService,
    private readonly prisma: PrismaService,
  ) {}

  @Auditar('accesos.abrir')
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR')
  @Post('abrir')
  @ApiOperation({ summary: 'Apertura remota de una o varias puertas' })
  async abrir(@Usuario() quien: UsuarioActual, @Body() dto: AbrirPuertaDto) {
    const tenantId = this.exigirTenant(quien);
    const puertas = await this.prisma.puerta.findMany({
      where: {
        id: { in: dto.puertaIds },
        sitio: { tenantId },
      },
    });
    if (puertas.length !== dto.puertaIds.length) {
      // Misma respuesta si la puerta no existe o es de otro plantel: no filtramos
      // el inventario ajeno.
      throw new NotFoundException('Alguna puerta no existe en el inventario local');
    }
    return this.hct.api.abrirPuerta(puertas.map((p: { hctResourceId: string }) => p.hctResourceId));
  }

  /**
   * Marcajes crudos de HCT. La cuenta HCT no aísla por colegio: solo
   * SUPER_ADMIN (ops) puede pedir este dump. El resto usa GET eventos,
   * que ya filtra por persona/puerta del tenant.
   */
  @Roles('SUPER_ADMIN')
  @Get('registros')
  @ApiOperation({ summary: 'Marcajes directo de HCT (fuente de verdad, solo ops)' })
  registros(@Query() q: ConsultarRegistrosDto) {
    return this.hct.api.registrosDePaso({
      beginTime: q.desde,
      endTime: q.hasta,
      pageIndex: q.pagina ?? 1,
      pageSize: q.porPagina ?? 200,
    });
  }

  // RECEPCION está en la caseta, que es literalmente la entrada del
  // colegio: ver quién pasa es su trabajo. Hasta ahora un maestro de
  // aula veía más que quien está en la puerta.
  // DOCENTE fuera: ver el plantel entero con persona incluida es la misma
  // fuga que se cerró en padrón/boletas. Caseta y dirección sí lo necesitan.
  @Roles('ADMIN', 'DIRECTOR', 'OPERADOR', 'RECEPCION', 'SUPER_ADMIN')
  @Get('eventos')
  @ApiOperation({
    summary: 'Eventos ya ingeridos por el worker (rápido, sin gastar cuota)',
  })
  async eventos(@Usuario() quien: UsuarioActual) {
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para listar eventos');
    }
    const tenantId = quien.tenantId;
    // Una dirección con nivel o carrera solo ve los pasos de SUS alumnos (decisión a, 05-12-2026): el evento
    // lleva el nombre del menor. Sin nivel ni carrera: 403 que dice qué hacer, no «no pasó nadie».
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    const soloSusAlumnos =
      alcance.tipo === 'TODO' ? [] : [{ persona: { is: { alumno: { is: dondeAlumno(alcance) } } } }];
    return this.prisma.eventoAcceso.findMany({
      where: {
        AND: [{ OR: [{ persona: { tenantId } }, { puerta: { sitio: { tenantId } } }] }, ...soloSusAlumnos],
      },
      orderBy: { ocurrioEn: 'desc' },
      take: 200,
      // Prefectura y caja no ven el estado del rostro del menor (decisión b, 05-12-2026): su `persona` viaja sin el
      // espejo de la autorización biométrica ni la llave del rostro, solo con lo que pinta la caseta.
      include: {
        persona: vistaDeContactos(quien).biometria
          ? true
          : { select: { id: true, nombre: true, tipo: true, tenantId: true, activo: true } },
        puerta: true,
      },
    });
  }

  // La clave BLE abre puertas sin pasar por la API: es material sensible.
  // GET, pero se audita: leer esta clave es llevarse la llave del edificio.
  // Solo SUPER_ADMIN: en HCT una cuenta = un AES compartido; un ADMIN de
  // colegio A no debe poder leer la llave si comparten inventario.
  @Auditar('accesos.leer-clave-bluetooth')
  @Roles('SUPER_ADMIN')
  @Get('bluetooth')
  @ApiOperation({ summary: 'Clave AES para abrir puertas por BLE desde la app móvil' })
  bluetooth() {
    return this.hct.api.claveBluetooth();
  }

  private exigirTenant(quien: UsuarioActual): string {
    if (!quien.tenantId) {
      throw new ForbiddenException('Se requiere tenant para operar puertas');
    }
    return quien.tenantId;
  }
}
