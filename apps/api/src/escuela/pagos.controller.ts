import { BadRequestException, Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { PagosService, type ProveedorCheckout } from './pagos.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { LecturaRecortada } from '../auth/decoradores/lectura-recortada.decorator';
import { PlantelEnteroGuard } from '../auth/guards/plantel-entero.guard';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';

/** Los cuatro de `EstadoCargo`. Se valida a mano: la ruta no usa DTO. */
const ESTADOS_CARGO = ['PENDIENTE', 'PAGADO', 'VENCIDO', 'CONDONADO'];

/**
 * Un `?pagina=abc` silencioso acaba en la página 1 sin que nadie lo sepa.
 *
 * Los mismos límites que `dto/paginacion.dto.ts` (1..500), a propósito: esta
 * ruta no usa DTO —el resto de sus parámetros no lo necesitan— pero el
 * contrato que ve el cliente tiene que ser el mismo en toda la API.
 */
function numero(valor: string | undefined, campo: string, maximo?: number): number | undefined {
  if (valor === undefined || valor === '') return undefined;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException(`${campo} debe ser un entero mayor o igual a 1`);
  }
  if (maximo !== undefined && n > maximo) {
    throw new BadRequestException(`${campo} no puede pasar de ${maximo}`);
  }
  return n;
}

// F3-PAGOS — checkout / condonar / listado (TUTOR puede pagar, no condonar)
@ApiTags('pagos')
@Ambito('dinero')
// Una dirección con nivel o carrera solo lee la lista de cargos de su recorte (`@LecturaRecortada`); cobrar,
// condonar, conciliar y los comprobantes le dan 403 (decisión a, 05-12-2026).
@UseGuards(PlantelEnteroGuard)
@Controller('tenants/:tenantId/cobranza')
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  /**
   * Paginación OPCIONAL y compatible hacia atrás: sin `pagina` ni `porPagina`
   * la respuesta es el arreglo completo de siempre. Con cualquiera de los dos
   * es el sobre `{ total, pagina, porPagina, lista }` de `PaginacionDto`, más
   * `paginas` y `totales`, porque quien pagina deja de poder sumar la
   * colección en el navegador —que es lo que hace hoy la pantalla de
   * cobranza— y necesita los agregados del servidor.
   */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'TUTOR')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerCargos)
  @LecturaRecortada()
  @Get('cargos')
  @ApiQuery({ name: 'pagina', required: false, type: Number })
  @ApiQuery({ name: 'porPagina', required: false, type: Number, description: 'Máximo 500' })
  @ApiQuery({ name: 'estado', required: false, enum: ESTADOS_CARGO })
  @ApiQuery({ name: 'cicloId', required: false, type: String })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    description: 'Alumno o familia (sin acento fiable aún)',
  })
  listar(
    @Param('tenantId') tenantId: string,
    @Usuario() actor: UsuarioActual,
    @Query('pagina') pagina?: string,
    @Query('porPagina') porPagina?: string,
    @Query('estado') estado?: string,
    @Query('cicloId') cicloId?: string,
    @Query('q') q?: string,
  ) {
    if (estado !== undefined && !ESTADOS_CARGO.includes(estado)) {
      throw new BadRequestException(`estado debe ser uno de: ${ESTADOS_CARGO.join(', ')}`);
    }
    return this.pagos.listarCargos(tenantId, actor, {
      pagina: numero(pagina, 'pagina'),
      porPagina: numero(porPagina, 'porPagina', 500),
      estado,
      cicloId: cicloId?.trim() || undefined,
      q: q?.trim() || undefined,
    });
  }

  @Roles('TUTOR')
  @Get('cuota')
  @ApiOperation({ summary: 'La cuota de acceso de los hijos del tutor y con qué se puede pagar en línea' })
  cuota(@Param('tenantId') tenantId: string, @Usuario() actor: UsuarioActual) {
    return this.pagos.cuotaDeLaFamilia(tenantId, actor);
  }

  @Roles('TUTOR')
  @Get('cuota/:cargoId/estado')
  @ApiOperation({ summary: 'Cómo quedó el pago de una cuota: se le pregunta a la pasarela si su aviso no ha llegado' })
  estadoDeCuota(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Usuario() actor: UsuarioActual,
  ) {
    return this.pagos.estadoDeCuota(tenantId, cargoId, actor);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'TUTOR')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePagar)
  @Post('cargos/:cargoId/checkout')
  checkout(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Body() body: { proveedor?: ProveedorCheckout; motivo?: string; origen?: string },
    @Usuario() actor: UsuarioActual,
  ) {
    // Por omisión, la intención normal: cobrar. Era `?? 'DEMO'`, es decir que
    // un cuerpo vacío —o un cliente viejo— daba el cargo por pagado sin cobrar.
    // Si el colegio no tiene pasarela, el servicio responde 503: ya no cae a
    // simulación. `motivo` solo lo mira DEMO, y ahí es obligatorio.
    const proveedor = body?.proveedor ?? 'STRIPE';
    return this.pagos.checkout(tenantId, cargoId, proveedor, actor, body?.motivo ?? '', body?.origen);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('cargos/:cargoId/condonar')
  condonar(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Body() body: { motivo: string },
    @Usuario() actor: UsuarioActual,
  ) {
    return this.pagos.condonar(tenantId, cargoId, body?.motivo ?? '', actor);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('conciliar')
  @ApiOperation({ summary: 'Pregunta a la pasarela por los pagos pendientes cuyo aviso no llegó' })
  conciliar(@Param('tenantId') tenantId: string, @Usuario() actor: UsuarioActual) {
    return this.pagos.conciliar(tenantId, actor);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'TUTOR')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerCargos)
  @Get('cargos/:cargoId/comprobante')
  @ApiOperation({ summary: 'Comprobante de un cargo pagado' })
  comprobante(
    @Param('tenantId') tenantId: string,
    @Param('cargoId') cargoId: string,
    @Usuario() actor: UsuarioActual,
  ) {
    return this.pagos.comprobante(tenantId, cargoId, actor);
  }
}
