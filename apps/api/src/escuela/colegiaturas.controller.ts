import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { CobroColegioService } from './cobro-colegio.service';
import { ColegiaturasService } from './colegiaturas.service';
import { PlanCobroService } from './plan-cobro.service';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { PlantelEnteroGuard } from '../auth/guards/plantel-entero.guard';
import { SoloAdministracionGuard } from '../auth/guards/solo-administracion.guard';

const COBRANZA = ['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'] as const;
const PAGAN = ['TUTOR', 'ALUMNO'] as const;

/**
 * Colegiaturas, inscripciones y demás cobros del colegio a las familias.
 * Administración: catálogo, cargos, becas, planes, caja, reporte y cuentas de
 * cobro. Familia (y alumno universitario): estado de cuenta, pagar en línea
 * y recibos.
 */
@ApiTags('colegiaturas')
@Ambito('dinero')
// Una dirección con nivel o carrera no entra: la cobranza todavía no se recorta por nivel (decisión a, 05-12-2026).
@UseGuards(PlantelEnteroGuard)
@Controller('tenants/:tenantId/colegiaturas')
export class ColegiaturasController {
  constructor(
    private readonly colegiaturas: ColegiaturasService,
    private readonly cobro: CobroColegioService,
    private readonly planesCobro: PlanCobroService,
  ) {}

  // ── Plan de cobro por nivel (bloque 4): de aquí nacen los cargos de cada inscripción ──
  @Roles(...COBRANZA)
  @Get('planes')
  @ApiOperation({ summary: 'Planes de cobro del ciclo vigente por nivel, con calendario y ejemplo de una familia' })
  planes(@Param('tenantId') t: string, @Usuario() u: UsuarioActual) {
    return this.planesCobro.planes(t, u);
  }

  @Roles(...COBRANZA)
  @Post('planes/faltantes')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cargos que faltan según los planes: vista previa, o los crea con ?confirmar=1' })
  faltantes(@Param('tenantId') t: string, @Usuario() u: UsuarioActual, @Query('confirmar') confirmar?: string) {
    return this.planesCobro.faltantes(t, u, confirmar === '1' || confirmar === 'true');
  }

  @Roles(...COBRANZA)
  @Patch('planes/:planId')
  @ApiOperation({ summary: 'Guarda el plan de un nivel (los cargos ya generados no cambian)' })
  guardarPlan(
    @Param('tenantId') t: string,
    @Param('planId') planId: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, unknown>,
  ) {
    return this.planesCobro.guardar(t, u, planId, b ?? {});
  }

  // ── Administración ──
  @Roles(...COBRANZA)
  @Get('config')
  config(@Param('tenantId') t: string) {
    return this.colegiaturas.config(t);
  }

  @Roles(...COBRANZA)
  @Put('config')
  @ApiOperation({ summary: 'Recargos por mora (la comisión solo la cambia la plataforma)' })
  guardarConfig(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.guardarConfig(t, u, b ?? {});
  }

  @Roles(...COBRANZA)
  @Get('cuentas')
  cuentas(@Param('tenantId') t: string, @Usuario() u: UsuarioActual) {
    return this.cobro.cuentas(t, u);
  }

  @Roles(...COBRANZA)
  @Post('cuentas/stripe')
  @ApiOperation({ summary: 'Alta de la cuenta Stripe del colegio (devuelve el enlace de alta)' })
  conectarStripe(@Param('tenantId') t: string, @Usuario() u: UsuarioActual) {
    return this.cobro.conectarStripe(t, u);
  }

  @Roles(...COBRANZA)
  @Get('cuentas/mercadopago/autorizar')
  urlMercadoPago(@Param('tenantId') t: string, @Usuario() u: UsuarioActual) {
    return this.cobro.urlMercadoPago(t, u);
  }

  @Roles(...COBRANZA)
  @Post('cuentas/mercadopago/conectar')
  conectarMercadoPago(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: { code?: string; state?: string },
  ) {
    return this.cobro.conectarMercadoPago(t, u, b?.code ?? '', b?.state ?? '');
  }

  @Roles(...COBRANZA)
  @Get('conceptos')
  conceptos(@Param('tenantId') t: string) {
    return this.colegiaturas.conceptos(t);
  }

  @Roles(...COBRANZA)
  @Post('conceptos')
  crearConcepto(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.crearConcepto(t, u, b ?? {});
  }

  @Roles(...COBRANZA)
  @Patch('conceptos/:id')
  editarConcepto(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.editarConcepto(t, u, id, b ?? {});
  }

  @Roles(...COBRANZA)
  @Post('cargos/generar')
  @ApiOperation({ summary: 'Genera cargos de un concepto por grupo, nivel o alumnos, uno por mes' })
  generar(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.generarCargos(t, u, b ?? {});
  }

  @Roles(...COBRANZA)
  @Ambito('caja')
  @Get('cargos')
  cargos(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
    @Query('estado') estado?: string,
    @Query('periodo') periodo?: string,
    @Query('vencidos') vencidos?: string,
  ) {
    return this.colegiaturas.cargos(t, u, {
      alumnoId,
      estado,
      periodo,
      vencidos: vencidos === '1',
    });
  }

  @Roles(...COBRANZA)
  @Post('cargos/:id/condonar')
  condonar(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Usuario() u: UsuarioActual,
    @Body() b: { motivo?: string },
  ) {
    return this.colegiaturas.condonar(t, u, id, b?.motivo ?? '');
  }

  @Roles(...COBRANZA)
  @Post('cargos/:id/plan')
  @ApiOperation({ summary: 'Divide un cargo en parcialidades' })
  plan(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Usuario() u: UsuarioActual,
    @Body() b: { parcialidades?: number; primerVence?: string; cada?: 'MES' | number },
  ) {
    return this.colegiaturas.planDePagos(t, u, id, b ?? {});
  }

  @Roles(...COBRANZA)
  @Get('becas')
  becas(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
  ) {
    return this.colegiaturas.becas(t, u, alumnoId);
  }

  @Roles(...COBRANZA)
  @Post('becas')
  crearBeca(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.crearBeca(t, u, b ?? {});
  }

  @Roles(...COBRANZA)
  @Delete('becas/:id')
  desactivarBeca(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Usuario() u: UsuarioActual,
  ) {
    return this.colegiaturas.desactivarBeca(t, u, id);
  }

  @Roles(...COBRANZA)
  @Ambito('caja')
  @Post('caja')
  @ApiOperation({ summary: 'Registra un pago en efectivo, transferencia o terminal' })
  caja(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: Record<string, never>,
  ) {
    return this.colegiaturas.registrarPagoCaja(t, u, b ?? {});
  }

  @Roles(...COBRANZA)
  @Ambito('caja')
  @Get('pagos')
  @ApiOperation({
    summary:
      'Historial de pagos con quién cobró, filtros (días, medio, alumno o folio, cajera) y páginas',
  })
  pagos(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('estado') estado?: string,
    @Query('medio') medio?: string,
    @Query('alumnoId') alumnoId?: string,
    @Query('q') q?: string,
    @Query('cajeroId') cajeroId?: string,
    @Query('pagina') pagina?: string,
    @Query('porPagina') porPagina?: string,
  ) {
    return this.colegiaturas.pagos(t, u, {
      desde,
      hasta,
      estado,
      medio,
      alumnoId,
      q,
      cajeroId,
      pagina,
      porPagina,
    });
  }

  @Roles(...COBRANZA)
  @Ambito('caja')
  @Get('corte')
  @ApiOperation({ summary: 'Corte de caja de un día: por medio, por cajera, anulados aparte y la lista de cobros' })
  corte(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('dia') dia?: string,
    @Query('cajeroId') cajeroId?: string,
  ) {
    return this.colegiaturas.corte(t, u, { dia, cajeroId });
  }

  // Solo administración (Adam, 05-12-2026): ni la caja ni dirección ni rectoría, y tampoco el soporte de la
  // plataforma (coordinación, 05-12-2026): `RolesGuard` deja pasar a SUPER_ADMIN por cualquier `@Roles`, así que
  // lo cierra `SoloAdministracionGuard`. El mismo juego de roles que la capacidad `puedeAnularCobros` (la web no
  // enseña el botón a nadie más); el servicio lo vuelve a comprobar.
  @UseGuards(SoloAdministracionGuard)
  @Roles('ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeAnularCobros)
  @Post('pagos/:id/anular')
  @ApiOperation({ summary: 'Anula un cobro de caja con motivo: queda registrado y los cargos vuelven a pendiente' })
  anular(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Usuario() u: UsuarioActual,
    @Body() b: { motivo?: string },
  ) {
    return this.colegiaturas.anular(t, u, id, b?.motivo ?? '');
  }

  @Roles(...COBRANZA)
  @Post('conciliar')
  conciliar(@Param('tenantId') t: string, @Usuario() u: UsuarioActual) {
    return this.cobro.conciliar(t, u);
  }

  @Roles(...COBRANZA)
  // Ámbito del dinero: rectoría entra; caja no (la portada de caja ya no lo pide).
  @Ambito('dinero')
  @Get('reporte')
  reporte(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
  ) {
    return this.colegiaturas.reporte(t, u, new Date(desde), new Date(hasta));
  }

  // ── Familia y alumno universitario ──
  @Roles(...COBRANZA, ...PAGAN)
  @Ambito('caja', 'familia')
  @Get('estado-de-cuenta')
  estadoDeCuenta(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Query('alumnoId') alumnoId?: string,
  ) {
    return this.colegiaturas.estadoDeCuenta(t, u, alumnoId);
  }

  @Roles(...PAGAN)
  @Post('pagar')
  @ApiOperation({ summary: 'Abre el pago en línea de los cargos elegidos (Stripe o Mercado Pago)' })
  pagar(
    @Param('tenantId') t: string,
    @Usuario() u: UsuarioActual,
    @Body() b: { cargoIds?: string[]; medio?: string; origen?: string },
  ) {
    return this.cobro.pagar(t, u, b ?? {});
  }

  @Roles(...COBRANZA, ...PAGAN)
  @Ambito('caja', 'familia')
  @Get('pagos/:id')
  estadoDePago(@Param('tenantId') t: string, @Param('id') id: string, @Usuario() u: UsuarioActual) {
    return this.cobro.estadoDePago(t, u, id);
  }

  @Roles(...COBRANZA, ...PAGAN)
  @Ambito('caja', 'familia')
  @Get('pagos/:id/recibo')
  recibo(@Param('tenantId') t: string, @Param('id') id: string, @Usuario() u: UsuarioActual) {
    return this.colegiaturas.recibo(t, u, id);
  }
}
