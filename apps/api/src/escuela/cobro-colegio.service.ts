import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import { ColegiaturasService, ROLES_COBRANZA, candadoDeCobro } from './colegiaturas.service';
import { comisionCentavos } from './dominio/colegiaturas';
import { mensajePagoRecibido } from './mensajeria/plantilla-acceso';
import { NotificacionesService } from './notificaciones.service';

type Proveedor = 'STRIPE' | 'MERCADOPAGO';

/**
 * Cobro en línea a nombre del colegio (decisión de Adam, 02-12-2026).
 *
 *  · Stripe Connect con **cargos directos**: la sesión se crea EN la cuenta
 *    del colegio (`Stripe-Account`), Stripe le cobra su comisión al colegio
 *    como a cualquier comercio y la plataforma recibe `application_fee_amount`.
 *    Con cargos de destino la comisión de Stripe (~3.6 %) la pagaría la
 *    plataforma y un 1 % saldría a pérdida.
 *  · Mercado Pago Marketplace: el colegio conecta su cuenta por OAuth; la
 *    preferencia se crea con su token y `marketplace_fee` es la comisión.
 *
 * El monto lo calcula el servidor con lo guardado (`lineasParaCobrar`); el
 * navegador solo elige cargos y pasarela.
 */
@Injectable()
export class CobroColegioService {
  private readonly logger = new Logger(CobroColegioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly colegiaturas: ColegiaturasService,
    private readonly bitacora: BitacoraService,
    @Optional() private readonly notificaciones?: NotificacionesService,
  ) {}

  // ─── Ajustes y utilidades ───────────────────────────────────────────────

  private v(nombre: string) {
    return (this.config.get<string>(nombre) ?? '').trim();
  }

  private enProduccion() {
    return this.v('NODE_ENV').toLowerCase() === 'production';
  }

  private fetchPasarela(url: string, init: RequestInit): Promise<Response> {
    const ms = Number(this.config.get('PASARELA_TIMEOUT_MS', 15_000)) || 15_000;
    return fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  }

  private webBase() {
    return (this.v('PUBLIC_WEB_URL') || `http://localhost:${this.v('WEB_PORT') || '3000'}`).replace(
      /\/+$/,
      '',
    );
  }

  private apiBase() {
    return this.v('PUBLIC_API_URL').replace(/\/+$/, '');
  }

  /**
   * Llave para cifrar los tokens de Mercado Pago de cada colegio. En
   * producción es obligatoria y propia (`PAGOS_CLAVE`); en desarrollo cae a
   * `JWT_SECRET` para no estorbar.
   */
  private llave(): Buffer {
    const propia = this.v('PAGOS_CLAVE');
    if (propia.length >= 32)
      return Buffer.from(hkdfSync('sha256', propia, 'acceso-escuelas', 'pagos-colegio-v1', 32));
    // Solo desarrollo y pruebas caen a JWT_SECRET; cualquier otro entorno falla cerrado.
    if (!['', 'development', 'test'].includes(this.v('NODE_ENV').toLowerCase())) {
      throw new ServiceUnavailableException('PAGOS_CLAVE (32+ caracteres) no está configurada.');
    }
    const jwt = this.v('JWT_SECRET') || 'solo-desarrollo';
    return Buffer.from(hkdfSync('sha256', jwt, 'acceso-escuelas', 'pagos-colegio-dev', 32));
  }

  cifrar(texto: string, aad: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.llave(), iv);
    c.setAAD(Buffer.from(aad));
    const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return [
      'p1',
      iv.toString('base64'),
      c.getAuthTag().toString('base64'),
      datos.toString('base64'),
    ].join('.');
  }

  descifrar(guardado: string, aad: string): string {
    const [v, iv, tag, datos] = guardado.split('.');
    if (v !== 'p1') throw new Error('formato de secreto desconocido');
    const d = createDecipheriv('aes-256-gcm', this.llave(), Buffer.from(iv, 'base64'));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
  }

  private stripeKey() {
    const k = this.v('STRIPE_SECRET_KEY');
    if (!k) throw new ServiceUnavailableException('La plataforma no tiene configurado Stripe.');
    return k;
  }

  private async stripe(
    metodo: 'GET' | 'POST',
    ruta: string,
    params?: URLSearchParams,
    extra: Record<string, string> = {},
  ) {
    const res = await this.fetchPasarela(`https://api.stripe.com/v1${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${this.stripeKey()}`,
        ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...extra,
      },
      body: params,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
      error?: { message?: string };
    };
    return { ok: res.ok, data };
  }

  private async registrar(
    tenantId: string,
    actor: UsuarioActual | undefined,
    accion: string,
    detalle: unknown,
  ) {
    await this.bitacora
      .registrar({
        usuario: actor,
        tenantId: actor?.tenantId ?? tenantId,
        accion,
        metodo: 'SERVICIO',
        ruta: `/api/tenants/${tenantId}/colegiaturas`,
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle,
      })
      .catch(() => undefined);
  }

  // ─── Cuentas del colegio ────────────────────────────────────────────────

  async cuentas(tenantId: string, actor: UsuarioActual) {
    this.colegiaturas.exigirCobranza(actor);
    const cuentas = await this.prisma.cuentaCobroColegio.findMany({ where: { tenantId } });
    // Stripe: el estado real se pregunta (el colegio pudo terminar su alta hace un minuto).
    for (const c of cuentas) {
      if (c.proveedor === 'STRIPE' && c.stripeAccountId && c.estado !== 'DESCONECTADA') {
        await this.refrescarStripe(c.id, c.stripeAccountId).catch(() => undefined);
      }
    }
    const frescas = await this.prisma.cuentaCobroColegio.findMany({ where: { tenantId } });
    const cfg = await this.colegiaturas.config(tenantId);
    return {
      comisionBps: cfg.comisionBps,
      cuentas: frescas.map((c) => ({
        proveedor: c.proveedor,
        estado: c.estado,
        cobrosHabilitados: c.cobrosHabilitados,
        conectadaEn: c.creadoEn,
      })),
    };
  }

  private async refrescarStripe(cuentaId: string, acct: string) {
    const r = await this.stripe('GET', `/accounts/${encodeURIComponent(acct)}`);
    if (!r.ok) return;
    const cobra = r.data.charges_enabled === true;
    const pendientes =
      (r.data.requirements as { currently_due?: unknown[] } | undefined)?.currently_due ?? [];
    await this.prisma.cuentaCobroColegio.update({
      where: { id: cuentaId },
      data: {
        cobrosHabilitados: cobra,
        estado: cobra ? 'ACTIVA' : r.data.details_submitted ? 'RESTRINGIDA' : 'PENDIENTE',
      },
    });
    return { cobra, pendientes: pendientes.length };
  }

  /** Da de alta (o retoma) la cuenta Stripe del colegio y devuelve el enlace de alta. */
  async conectarStripe(tenantId: string, actor: UsuarioActual) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('La cuenta de cobro la conecta administración o dirección.');
    }
    let cuenta = await this.prisma.cuentaCobroColegio.findUnique({
      where: { tenantId_proveedor: { tenantId, proveedor: 'STRIPE' } },
    });
    if (!cuenta?.stripeAccountId) {
      const p = new URLSearchParams();
      p.set('country', 'MX');
      p.set('default_currency', 'mxn');
      // El colegio paga las comisiones de Stripe y tiene su propio panel.
      p.set('controller[fees][payer]', 'account');
      p.set('controller[losses][payments]', 'stripe');
      p.set('controller[stripe_dashboard][type]', 'full');
      p.set('capabilities[card_payments][requested]', 'true');
      p.set('metadata[tenantId]', tenantId);
      const r = await this.stripe('POST', '/accounts', p, {
        'Idempotency-Key': `cuenta:${tenantId}`,
      });
      if (!r.ok || typeof r.data.id !== 'string') {
        throw new BadRequestException(r.data.error?.message ?? 'Stripe no creó la cuenta.');
      }
      cuenta = await this.prisma.cuentaCobroColegio.upsert({
        where: { tenantId_proveedor: { tenantId, proveedor: 'STRIPE' } },
        update: { stripeAccountId: r.data.id, estado: 'PENDIENTE' },
        create: { tenantId, proveedor: 'STRIPE', stripeAccountId: r.data.id },
      });
    }
    const l = new URLSearchParams();
    l.set('account', cuenta.stripeAccountId!);
    // Vuelve a donde se pidió: la consola de la plataforma o la pantalla del colegio.
    const vuelta = actor.rol === 'SUPER_ADMIN' ? '/consola' : '/colegiaturas';
    l.set('refresh_url', `${this.webBase()}${vuelta}?cuenta=stripe-reintentar`);
    l.set('return_url', `${this.webBase()}${vuelta}?cuenta=stripe-listo`);
    l.set('type', 'account_onboarding');
    const link = await this.stripe('POST', '/account_links', l);
    if (!link.ok || typeof link.data.url !== 'string') {
      throw new BadRequestException(link.data.error?.message ?? 'Stripe no dio el enlace de alta.');
    }
    await this.registrar(tenantId, actor, 'colegiaturas.cuenta-stripe', { estado: cuenta.estado });
    return { url: link.data.url };
  }

  // Mercado Pago: OAuth con `state` firmado (lleva plantel, usuario y caducidad).

  private firmarEstado(datos: string) {
    // Llave derivada aparte: la de cifrar no se reutiliza para firmar.
    const firma = Buffer.from(
      hkdfSync('sha256', this.llave(), 'acceso-escuelas', 'mp-oauth-state', 32),
    );
    return createHmac('sha256', firma).update(`mp-oauth:${datos}`).digest('base64url');
  }

  urlMercadoPago(tenantId: string, actor: UsuarioActual, ahora = Date.now()) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('La cuenta de cobro la conecta administración o dirección.');
    }
    const clientId = this.v('MP_CLIENT_ID');
    const redirect = this.v('MP_REDIRECT_URI');
    if (!clientId || !redirect)
      throw new ServiceUnavailableException('La plataforma no tiene la app de Mercado Pago.');
    const datos = `${tenantId}.${actor.id}.${ahora + 15 * 60_000}.${randomBytes(6).toString('hex')}`;
    const state = `${Buffer.from(datos).toString('base64url')}.${this.firmarEstado(datos)}`;
    const u = new URL('https://auth.mercadopago.com/authorization');
    u.searchParams.set('client_id', clientId);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('platform_id', 'mp');
    u.searchParams.set('state', state);
    u.searchParams.set('redirect_uri', redirect);
    return { url: u.toString() };
  }

  async conectarMercadoPago(
    tenantId: string,
    actor: UsuarioActual,
    code: string,
    state: string,
    ahora = Date.now(),
  ) {
    if (!['SUPER_ADMIN', 'ADMIN', 'DIRECTOR'].includes(actor.rol)) {
      throw new ForbiddenException('La cuenta de cobro la conecta administración o dirección.');
    }
    const [b64, firma] = String(state ?? '').split('.');
    const datos = b64 ? Buffer.from(b64, 'base64url').toString('utf8') : '';
    const esperada = Buffer.from(this.firmarEstado(datos));
    const recibida = Buffer.from(firma ?? '');
    if (!datos || esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) {
      throw new UnauthorizedException('El enlace de Mercado Pago no es válido. Vuelve a empezar.');
    }
    const [t, u, exp] = datos.split('.');
    if (t !== tenantId || u !== actor.id || Number(exp) < ahora) {
      throw new UnauthorizedException('El enlace de Mercado Pago caducó o es de otra cuenta.');
    }
    if (!/^[A-Za-z0-9_-]{6,200}$/.test(String(code ?? '')))
      throw new BadRequestException('Código inválido.');
    const tokens = await this.tokenMp({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.v('MP_REDIRECT_URI'),
    });
    await this.prisma.cuentaCobroColegio.upsert({
      where: { tenantId_proveedor: { tenantId, proveedor: 'MERCADOPAGO' } },
      update: this.datosToken(tenantId, tokens),
      create: { tenantId, proveedor: 'MERCADOPAGO', ...this.datosToken(tenantId, tokens) },
    });
    await this.registrar(tenantId, actor, 'colegiaturas.cuenta-mp', { mpUserId: tokens.user_id });
    return { conectada: true };
  }

  private async tokenMp(cuerpo: Record<string, string>) {
    const clientId = this.v('MP_CLIENT_ID');
    const secret = this.v('MP_CLIENT_SECRET');
    if (!clientId || !secret)
      throw new ServiceUnavailableException('La plataforma no tiene la app de Mercado Pago.');
    const res = await this.fetchPasarela('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: secret, ...cuerpo }),
    });
    const d = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      user_id?: number | string;
      expires_in?: number;
      message?: string;
    };
    if (!res.ok || !d.access_token || !d.user_id) {
      throw new BadRequestException(d.message ?? 'Mercado Pago no entregó el acceso.');
    }
    return d as {
      access_token: string;
      refresh_token?: string;
      user_id: number | string;
      expires_in?: number;
    };
  }

  private datosToken(
    tenantId: string,
    t: {
      access_token: string;
      refresh_token?: string;
      user_id: number | string;
      expires_in?: number;
    },
  ) {
    return {
      mpUserId: String(t.user_id),
      mpAccessTokenCifrado: this.cifrar(t.access_token, tenantId),
      mpRefreshTokenCifrado: t.refresh_token ? this.cifrar(t.refresh_token, tenantId) : null,
      mpTokenExpiraEn: new Date(Date.now() + (t.expires_in ?? 15_552_000) * 1000),
      estado: 'ACTIVA' as const,
      cobrosHabilitados: true,
    };
  }

  /** Token vigente del colegio en Mercado Pago; se renueva si vence en menos de 7 días. */
  private async tokenDelColegio(tenantId: string) {
    const c = await this.prisma.cuentaCobroColegio.findUnique({
      where: { tenantId_proveedor: { tenantId, proveedor: 'MERCADOPAGO' } },
    });
    if (!c?.mpAccessTokenCifrado || c.estado !== 'ACTIVA') return null;
    const vence = c.mpTokenExpiraEn?.getTime() ?? 0;
    if (vence - Date.now() < 7 * 86_400_000 && c.mpRefreshTokenCifrado) {
      try {
        const t = await this.tokenMp({
          grant_type: 'refresh_token',
          refresh_token: this.descifrar(c.mpRefreshTokenCifrado, tenantId),
        });
        await this.prisma.cuentaCobroColegio.update({
          where: { id: c.id },
          data: this.datosToken(tenantId, t),
        });
        return { token: t.access_token, userId: String(t.user_id) };
      } catch (e) {
        this.logger.warn(
          `No se pudo renovar el token de MP del plantel ${tenantId}: ${(e as Error).message}`,
        );
        if (vence < Date.now()) {
          await this.prisma.cuentaCobroColegio.update({
            where: { id: c.id },
            data: { estado: 'RESTRINGIDA', cobrosHabilitados: false },
          });
          return null;
        }
      }
    }
    return { token: this.descifrar(c.mpAccessTokenCifrado, tenantId), userId: c.mpUserId ?? '' };
  }

  // ─── Pagar en línea ─────────────────────────────────────────────────────

  async pagar(
    tenantId: string,
    actor: UsuarioActual,
    dto: { cargoIds?: string[]; medio?: string; origen?: string },
    ahora = new Date(),
  ) {
    if ((ROLES_COBRANZA as readonly string[]).includes(actor.rol)) {
      throw new ForbiddenException(
        'El pago en línea lo hace la familia; en caja se usa «registrar pago».',
      );
    }
    const medio = dto.medio as Proveedor;
    if (medio !== 'STRIPE' && medio !== 'MERCADOPAGO') {
      throw new BadRequestException('Pasarela: STRIPE o MERCADOPAGO.');
    }
    const permitidos = await this.colegiaturas.alumnosQuePuedePagar(tenantId, actor);
    if (!permitidos?.length) throw new ForbiddenException('No tienes cargos que pagar aquí.');
    if (!Array.isArray(dto.cargoIds)) throw new BadRequestException('Elige de 1 a 24 cargos.');
    const cargoIds = [...new Set(dto.cargoIds.map(String))].sort();
    // Primero se revisa que los cargos sean de sus hijos, del plantel y estén
    // pendientes: antes de esto no se lee ni se cierra ninguna sesión.
    const previo = await this.colegiaturas.lineasParaCobrar(tenantId, cargoIds, permitidos, ahora);
    if (medio === 'STRIPE' && previo.totalCentavos < 1_000) {
      throw new BadRequestException('Con tarjeta el mínimo es $10.00; paga ese cargo en caja.');
    }

    const cuenta = await this.prisma.cuentaCobroColegio.findUnique({
      where: { tenantId_proveedor: { tenantId, proveedor: medio } },
    });
    if (!cuenta || cuenta.estado !== 'ACTIVA' || !cuenta.cobrosHabilitados) {
      throw new ServiceUnavailableException('El colegio todavía no acepta pagos por esta vía.');
    }

    // ¿Ya hay una sesión abierta exactamente para estos cargos? Se reutiliza.
    const abiertos = await this.colegiaturas.pagosAbiertosDe(tenantId, cargoIds);
    const igual = abiertos.find(
      (p) =>
        p.medio === medio &&
        p.checkoutUrl &&
        p.expiraEn &&
        p.expiraEn.getTime() > ahora.getTime() + 5 * 60_000 &&
        p.lineas
          .map((l) => l.cargoId)
          .sort()
          .join(',') === cargoIds.join(','),
    );
    if (igual) return { pagoId: igual.id, checkoutUrl: igual.checkoutUrl, reutilizada: true };
    // Las demás que tocan estos cargos se cierran antes de abrir otra.
    for (const p of abiertos) await this.cerrarPago(p, ahora);

    const idempotencyKey = `${medio === 'STRIPE' ? 'stripe' : 'mp'}-col:${randomBytes(9).toString('hex')}`;

    // Bajo el candado del plantel (el mismo de caja, condonar y planes): los
    // cargos se vuelven a leer aquí dentro, así que nadie los cobra a la vez.
    const { pago, lineas, totalCentavos, moneda, comision } = await this.prisma.$transaction(
      async (tx) => {
        await candadoDeCobro(tx, tenantId);
        const otro = await this.colegiaturas.pagosAbiertosDe(tenantId, cargoIds, tx, ahora);
        if (otro.length)
          throw new ConflictException(
            'Ya se está abriendo un pago de estos cargos. Espera unos segundos.',
          );
        const l = await this.colegiaturas.lineasParaCobrar(
          tenantId,
          cargoIds,
          permitidos,
          ahora,
          tx,
        );
        const comision = comisionCentavos(
          l.totalCentavos,
          l.config.comisionBps,
          l.config.comisionMinCentavos,
        );
        const pago = await tx.pagoColegio.create({
          data: {
            tenantId,
            medio,
            estado: 'PENDIENTE',
            montoCentavos: l.totalCentavos,
            comisionCentavos: comision,
            moneda: l.moneda,
            usuarioId: actor.id,
            idempotencyKey,
            lineas: { create: l.lineas.map(({ alumnoId: _a, descripcion: _d, ...x }) => x) },
          },
        });
        return {
          pago,
          lineas: l.lineas,
          totalCentavos: l.totalCentavos,
          moneda: l.moneda,
          comision,
        };
      },
    );

    try {
      const sesion =
        medio === 'STRIPE'
          ? await this.sesionStripe(
              tenantId,
              cuenta.stripeAccountId!,
              pago.id,
              lineas,
              moneda,
              comision,
              idempotencyKey,
              dto.origen,
            )
          : await this.preferenciaMp(
              tenantId,
              pago.id,
              lineas,
              moneda,
              comision,
              idempotencyKey,
              dto.origen,
            );
      await this.prisma.pagoColegio.update({
        where: { id: pago.id },
        data: { idExterno: sesion.id, checkoutUrl: sesion.url, expiraEn: sesion.expiraEn },
      });
      await this.registrar(tenantId, actor, 'colegiaturas.pago-abierto', {
        pagoId: pago.id,
        medio,
        montoCentavos: totalCentavos,
        comisionCentavos: comision,
        cargos: cargoIds.length,
      });
      return { pagoId: pago.id, checkoutUrl: sesion.url, totalCentavos, reutilizada: false };
    } catch (e) {
      await this.prisma.pagoColegio.updateMany({
        where: { id: pago.id, estado: 'PENDIENTE' },
        data: { estado: 'FALLIDO' },
      });
      throw e;
    }
  }

  /** A dónde regresa la pasarela. Quien paga desde la app no tiene sesión en el navegador: `/pago-listo` no la pide. */
  private vuelta(pagoId: string, pago: 'ok' | 'cancelado' | 'fallo' | 'pendiente', origen?: string): string {
    return origen === 'APP'
      ? `${this.webBase()}/pago-listo?pago=${pago}`
      : `${this.webBase()}/colegiaturas?pago=${pago}&id=${pagoId}`;
  }

  private async sesionStripe(
    tenantId: string,
    acct: string,
    pagoId: string,
    lineas: Array<{ descripcion: string; totalCentavos: number }>,
    moneda: string,
    comision: number,
    idem: string,
    origen?: string,
  ) {
    const expiraEn = new Date(Date.now() + 60 * 60_000);
    const p = new URLSearchParams();
    p.set('mode', 'payment');
    p.set('locale', 'es-419');
    p.set('success_url', this.vuelta(pagoId, 'ok', origen));
    p.set('cancel_url', this.vuelta(pagoId, 'cancelado', origen));
    p.set('client_reference_id', pagoId);
    p.set('metadata[tipo]', 'colegiatura');
    p.set('metadata[pagoId]', pagoId);
    p.set('metadata[tenantId]', tenantId);
    p.set('payment_intent_data[metadata][pagoId]', pagoId);
    if (comision > 0) p.set('payment_intent_data[application_fee_amount]', String(comision));
    lineas.forEach((l, i) => {
      p.set(`line_items[${i}][quantity]`, '1');
      p.set(`line_items[${i}][price_data][currency]`, moneda.toLowerCase());
      p.set(`line_items[${i}][price_data][unit_amount]`, String(l.totalCentavos));
      p.set(`line_items[${i}][price_data][product_data][name]`, l.descripcion.slice(0, 250));
    });
    p.set('expires_at', String(Math.floor(expiraEn.getTime() / 1000)));
    const r = await this.stripe('POST', '/checkout/sessions', p, {
      'Stripe-Account': acct,
      'Idempotency-Key': idem,
    });
    if (!r.ok || typeof r.data.id !== 'string' || typeof r.data.url !== 'string') {
      throw new BadRequestException(r.data.error?.message ?? 'Stripe rechazó la sesión de pago.');
    }
    return { id: r.data.id, url: r.data.url, expiraEn };
  }

  private async preferenciaMp(
    tenantId: string,
    pagoId: string,
    lineas: Array<{ descripcion: string; totalCentavos: number }>,
    moneda: string,
    comision: number,
    idem: string,
    origen?: string,
  ) {
    const t = await this.tokenDelColegio(tenantId);
    if (!t)
      throw new ServiceUnavailableException(
        'La cuenta de Mercado Pago del colegio no está activa.',
      );
    const api = this.apiBase();
    if (!api && this.enProduccion()) throw new ServiceUnavailableException('Falta PUBLIC_API_URL.');
    const expiraEn = new Date(Date.now() + 24 * 60 * 60_000);
    const res = await this.fetchPasarela('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${t.token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idem,
      },
      body: JSON.stringify({
        external_reference: pagoId,
        metadata: { tipo: 'colegiatura', pagoId, tenantId },
        items: lineas.map((l) => ({
          title: l.descripcion.slice(0, 250),
          quantity: 1,
          currency_id: moneda,
          unit_price: l.totalCentavos / 100,
        })),
        marketplace_fee: comision / 100,
        back_urls: {
          success: this.vuelta(pagoId, 'ok', origen),
          failure: this.vuelta(pagoId, 'fallo', origen),
          pending: this.vuelta(pagoId, 'pendiente', origen),
        },
        auto_return: 'approved',
        // `source_news=webhooks`: que llegue como webhook firmado y no como IPN.
        notification_url: api
          ? `${api}/api/webhooks/pagos/mercadopago-colegio/${tenantId}?source_news=webhooks`
          : undefined,
        expires: true,
        expiration_date_to: expiraEn.toISOString(),
      }),
    });
    const d = (await res.json().catch(() => ({}))) as {
      id?: string;
      init_point?: string;
      message?: string;
    };
    if (!res.ok || !d.id || !d.init_point) {
      throw new BadRequestException(d.message ?? 'Mercado Pago rechazó la preferencia.');
    }
    return { id: String(d.id), url: d.init_point, expiraEn };
  }

  /**
   * Cierra un pago abierto antes de abrir otro sobre los mismos cargos. Solo
   * lo marca CANCELADO si la pasarela confirma que ya no se puede pagar; si
   * ya se pagó, lo aplica y avisa; si hay un pago en camino (OXXO), no deja.
   */
  private async cerrarPago(
    p: { id: string; tenantId: string; medio: string; idExterno: string | null; creadoEn: Date },
    ahora: Date,
  ) {
    if (!p.idExterno) {
      if (ahora.getTime() - p.creadoEn.getTime() < 60_000) {
        throw new ConflictException(
          'Ya se está abriendo un pago de estos cargos. Espera unos segundos.',
        );
      }
    } else if (p.medio === 'STRIPE') {
      const cuenta = await this.prisma.cuentaCobroColegio.findUnique({
        where: { tenantId_proveedor: { tenantId: p.tenantId, proveedor: 'STRIPE' } },
      });
      const acct = cuenta?.stripeAccountId;
      if (!acct) throw new ServiceUnavailableException('La cuenta Stripe del colegio no está.');
      const exp = await this.stripe(
        'POST',
        `/checkout/sessions/${encodeURIComponent(p.idExterno)}/expire`,
        undefined,
        {
          'Stripe-Account': acct,
        },
      );
      if (!exp.ok) {
        const s = await this.stripe(
          'GET',
          `/checkout/sessions/${encodeURIComponent(p.idExterno)}`,
          undefined,
          {
            'Stripe-Account': acct,
          },
        );
        if (!s.ok) throw new ServiceUnavailableException('Stripe no respondió; intenta de nuevo.');
        if (s.data.payment_status === 'paid') {
          await this.aplicarPago(p.id, {
            montoCentavos: s.data.amount_total as number,
            moneda: s.data.currency as string,
            referencia: s.data.id as string,
            tenantId: p.tenantId,
          });
          throw new ConflictException('Uno de estos cargos ya se pagó. Recarga.');
        }
        if (s.data.status !== 'expired') {
          throw new ConflictException(
            'Hay un pago en proceso (por ejemplo un vale de OXXO). Espera a que se acredite o venza.',
          );
        }
      }
    } else if (p.medio === 'MERCADOPAGO') {
      const t = await this.tokenDelColegio(p.tenantId);
      if (!t)
        throw new ServiceUnavailableException(
          'La cuenta de Mercado Pago del colegio no está activa.',
        );
      const b = await this.fetchPasarela(
        `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(p.id)}`,
        { headers: { Authorization: `Bearer ${t.token}` } },
      );
      if (!b.ok)
        throw new ServiceUnavailableException('Mercado Pago no respondió; intenta de nuevo.');
      const d = (await b.json().catch(() => ({}))) as {
        results?: Array<{
          id: number;
          status?: string;
          transaction_amount?: number;
          currency_id?: string;
        }>;
      };
      const aprobado = d.results?.find((r) => r.status === 'approved');
      if (aprobado) {
        await this.aplicarPago(p.id, {
          montoCentavos: Math.round(Number(aprobado.transaction_amount) * 100),
          moneda: aprobado.currency_id,
          referencia: String(aprobado.id),
          tenantId: p.tenantId,
        });
        throw new ConflictException('Uno de estos cargos ya se pagó. Recarga.');
      }
      if (d.results?.some((r) => r.status === 'pending' || r.status === 'in_process')) {
        throw new ConflictException(
          'Hay un pago en proceso (por ejemplo en OXXO). Espera a que se acredite o venza.',
        );
      }
      const put = await this.fetchPasarela(
        `https://api.mercadopago.com/checkout/preferences/${encodeURIComponent(p.idExterno)}`,
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${t.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expires: true, expiration_date_to: new Date().toISOString() }),
        },
      );
      if (!put.ok)
        throw new ServiceUnavailableException(
          'No se pudo cerrar el enlace anterior de Mercado Pago.',
        );
    }
    await this.prisma.pagoColegio.updateMany({
      where: { id: p.id, estado: 'PENDIENTE' },
      data: { estado: 'CANCELADO' },
    });
  }

  // ─── Acreditar ──────────────────────────────────────────────────────────

  /**
   * Único lugar donde un cobro en línea salda cargos. Acepta un pago
   * cancelado o fallido (el dinero entró aunque la sesión se diera por
   * cerrada) y exige que plantel, monto y moneda cuadren con lo guardado.
   */
  async aplicarPago(
    pagoId: string,
    aviso: { montoCentavos?: number; moneda?: string; referencia?: string; tenantId: string },
    ahora = new Date(),
  ): Promise<{ aplicado: boolean; resultado: string; folio?: number }> {
    const pago = await this.prisma.pagoColegio.findUnique({ where: { id: pagoId } });
    if (!pago) return { aplicado: false, resultado: 'sin-pago' };
    if (pago.tenantId !== aviso.tenantId) {
      this.logger.warn(`Aviso de cobro con plantel que no cuadra (pago ${pagoId})`);
      return { aplicado: false, resultado: 'tenant-no-cuadra' };
    }
    if (pago.estado === 'PAGADO') return { aplicado: false, resultado: 'aviso-repetido' };
    if (
      pago.medio === 'STRIPE' &&
      pago.idExterno &&
      aviso.referencia &&
      aviso.referencia !== pago.idExterno
    ) {
      this.logger.warn(`Cobro ${pagoId}: la sesión ${aviso.referencia} no es la del pago`);
      return { aplicado: false, resultado: 'sesion-no-cuadra' };
    }
    if (
      aviso.montoCentavos !== pago.montoCentavos ||
      !aviso.moneda ||
      aviso.moneda.toUpperCase() !== pago.moneda.toUpperCase()
    ) {
      this.logger.error(
        `Cobro ${pagoId}: la pasarela dice ${aviso.montoCentavos} ${aviso.moneda}, esperado ${pago.montoCentavos} ${pago.moneda}`,
      );
      await this.registrar(pago.tenantId, undefined, 'colegiaturas.monto-no-cuadra', {
        pagoId,
        esperado: pago.montoCentavos,
        recibido: aviso.montoCentavos ?? null,
      });
      return { aplicado: false, resultado: 'monto-no-cuadra' };
    }
    const r = await this.prisma.$transaction(async (tx) => {
      const tomado = await tx.pagoColegio.updateMany({
        where: { id: pagoId, estado: { in: ['PENDIENTE', 'CANCELADO', 'FALLIDO'] } },
        data: { estado: 'PAGADO', pagadoEn: ahora, referenciaExterna: aviso.referencia ?? null },
      });
      if (tomado.count !== 1) return null;
      return this.colegiaturas.saldar(tx, pagoId, pago.tenantId, ahora);
    });
    if (!r) return { aplicado: false, resultado: 'aviso-repetido' };
    await this.registrar(pago.tenantId, undefined, 'colegiaturas.pago-acreditado', {
      pagoId,
      medio: pago.medio,
      montoCentavos: pago.montoCentavos,
      folio: r.folio,
      requiereDevolucion: r.requiereDevolucion,
    });
    await this.avisarPagoRecibido(pago, r);
    return {
      aplicado: true,
      resultado: r.requiereDevolucion ? 'cobro-duplicado' : 'aplicado',
      folio: r.folio,
    };
  }

  /**
   * Le confirma el pago a quien lo hizo (el tutor o el alumno universitario) y
   * a nadie más. Nunca rompe el cobro: el dinero ya quedó registrado.
   */
  private async avisarPagoRecibido(
    pago: { id: string; tenantId: string; usuarioId: string | null; montoCentavos: number },
    saldado: { folio?: number; requiereDevolucion?: boolean },
  ): Promise<void> {
    if (!this.notificaciones || !pago.usuarioId) return;
    try {
      const u = await this.prisma.usuario.findUnique({
        where: { id: pago.usuarioId },
        select: { tutorId: true, alumnoId: true },
      });
      const destinatario = u?.tutorId
        ? { tutorId: u.tutorId }
        : u?.alumnoId
          ? { alumnoDestinoId: u.alumnoId }
          : null;
      if (!destinatario) return;
      await this.notificaciones.encolar({
        ...destinatario,
        tenantId: pago.tenantId,
        tipo: 'COBRO',
        ...mensajePagoRecibido(pago.montoCentavos, saldado),
        claveUnica: `pago:${pago.id}`,
      });
    } catch (e) {
      this.logger.warn(`Pago ${pago.id} aplicado, pero no se pudo avisar: ${(e as Error).message}`);
    }
  }

  /** Avisos de Stripe Connect (eventos en las cuentas de los colegios). */
  async webhookStripeConnect(evento: {
    type?: string;
    account?: string;
    data?: { object?: Record<string, unknown> };
  }) {
    const acct = evento.account;
    if (!acct) return { ignorado: true, motivo: 'sin-cuenta' };
    const cuenta = await this.prisma.cuentaCobroColegio.findUnique({
      where: { stripeAccountId: acct },
    });
    if (!cuenta) return { ignorado: true, motivo: 'cuenta-desconocida' };
    const tipo = evento.type ?? '';
    const obj = evento.data?.object ?? {};
    if (tipo === 'account.updated') {
      await this.refrescarStripe(cuenta.id, acct);
      return { ok: true, tipo };
    }
    if (tipo === 'account.application.deauthorized') {
      await this.prisma.cuentaCobroColegio.update({
        where: { id: cuenta.id },
        data: { estado: 'DESCONECTADA', cobrosHabilitados: false },
      });
      return { ok: true, tipo };
    }
    const meta = (obj.metadata ?? {}) as Record<string, string>;
    if (meta.tipo !== 'colegiatura' || !meta.pagoId) return { ignorado: true, tipo };
    if (meta.tenantId !== cuenta.tenantId) return { ignorado: true, motivo: 'tenant-no-cuadra' };
    if (tipo === 'checkout.session.expired' || tipo === 'checkout.session.async_payment_failed') {
      await this.prisma.pagoColegio.updateMany({
        where: { id: meta.pagoId, tenantId: cuenta.tenantId, estado: 'PENDIENTE' },
        data: { estado: tipo === 'checkout.session.expired' ? 'CANCELADO' : 'FALLIDO' },
      });
      return { ok: true, tipo };
    }
    if (
      tipo !== 'checkout.session.completed' &&
      tipo !== 'checkout.session.async_payment_succeeded'
    ) {
      return { ignorado: true, tipo };
    }
    if (obj.payment_status !== 'paid') return { ignorado: true, motivo: 'pago-no-confirmado' };
    const r = await this.aplicarPago(meta.pagoId, {
      montoCentavos: typeof obj.amount_total === 'number' ? obj.amount_total : undefined,
      moneda: typeof obj.currency === 'string' ? obj.currency : undefined,
      referencia: typeof obj.id === 'string' ? obj.id : undefined,
      tenantId: cuenta.tenantId,
    });
    return { ok: r.aplicado, tipo, resultado: r.resultado };
  }

  /** Aviso de Mercado Pago para un colegio: el pago se lee de vuelta con SU token. */
  async webhookMercadoPago(
    tenantId: string,
    body: { type?: string; data?: { id?: string | number } },
  ) {
    const id = body.data?.id;
    if (!id) return { ignorado: true, motivo: 'sin-id' };
    if (body.type && body.type !== 'payment')
      return { ignorado: true, motivo: `tipo-${body.type}` };
    if (!/^[\w-]{1,40}$/.test(tenantId) || !/^\d{1,30}$/.test(String(id))) {
      return { ignorado: true, motivo: 'id-invalido' };
    }
    const t = await this.tokenDelColegio(tenantId);
    if (!t) return { ignorado: true, motivo: 'sin-cuenta' };
    const res = await this.fetchPasarela(`https://api.mercadopago.com/v1/payments/${id}`, {
      headers: { Authorization: `Bearer ${t.token}` },
    });
    if (!res.ok) throw new BadRequestException('No se pudo consultar el pago en Mercado Pago');
    const pago = (await res.json()) as {
      status?: string;
      external_reference?: string;
      transaction_amount?: number;
      currency_id?: string;
      collector_id?: number | string;
    };
    // El pago tiene que haber caído en la cuenta de ESTE colegio.
    if (pago.collector_id !== undefined && String(pago.collector_id) !== t.userId) {
      return { ignorado: true, motivo: 'otra-cuenta' };
    }
    if (pago.status !== 'approved' || !pago.external_reference)
      return { ok: false, status: pago.status };
    const r = await this.aplicarPago(pago.external_reference, {
      montoCentavos:
        typeof pago.transaction_amount === 'number'
          ? Math.round(pago.transaction_amount * 100)
          : undefined,
      moneda: pago.currency_id,
      referencia: String(id),
      tenantId,
    });
    return { ok: r.aplicado, resultado: r.resultado };
  }

  /**
   * Cada tres horas: concilia los planteles con cuenta de cobro activa (por si
   * se perdió un aviso) y renueva los tokens de Mercado Pago que vencen pronto.
   */
  @Cron('17 */3 * * *')
  async conciliarTodos() {
    const cuentas = await this.prisma.cuentaCobroColegio.findMany({
      where: { estado: 'ACTIVA' },
      select: { tenantId: true },
      distinct: ['tenantId'],
    });
    for (const c of cuentas) {
      try {
        await this.conciliarPlantel(c.tenantId);
        await this.tokenDelColegio(c.tenantId);
      } catch (e) {
        this.logger.warn(`Conciliación del plantel ${c.tenantId}: ${(e as Error).message}`);
      }
    }
  }

  /** Pregunta a la pasarela por los pagos de los últimos 7 días sin acreditar. */
  async conciliar(tenantId: string, actor: UsuarioActual, ahora = new Date()) {
    this.colegiaturas.exigirCobranza(actor);
    return this.conciliarPlantel(tenantId, ahora);
  }

  private async conciliarPlantel(tenantId: string, ahora = new Date()) {
    const pagos = await this.prisma.pagoColegio.findMany({
      where: {
        tenantId,
        medio: { in: ['STRIPE', 'MERCADOPAGO'] },
        estado: { in: ['PENDIENTE', 'CANCELADO', 'FALLIDO'] },
        idExterno: { not: null },
        creadoEn: {
          gte: new Date(ahora.getTime() - 7 * 86_400_000),
          lte: new Date(ahora.getTime() - 10 * 60_000),
        },
      },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
    const cuentaStripe = await this.prisma.cuentaCobroColegio.findUnique({
      where: { tenantId_proveedor: { tenantId, proveedor: 'STRIPE' } },
    });
    const resumen = { revisados: 0, aplicados: 0, sinPago: 0, errores: 0 };
    for (let k = 0; k < pagos.length; k += 5) {
      await Promise.all(
        pagos.slice(k, k + 5).map(async (p) => {
          resumen.revisados++;
          try {
            if (p.medio === 'STRIPE') {
              if (!cuentaStripe?.stripeAccountId) {
                resumen.errores++;
                return;
              }
              const s = await this.stripe(
                'GET',
                `/checkout/sessions/${encodeURIComponent(p.idExterno!)}`,
                undefined,
                {
                  'Stripe-Account': cuentaStripe.stripeAccountId,
                },
              );
              if (s.ok && s.data.payment_status === 'paid') {
                const r = await this.aplicarPago(p.id, {
                  montoCentavos: s.data.amount_total as number,
                  moneda: s.data.currency as string,
                  referencia: s.data.id as string,
                  tenantId,
                });
                if (r.aplicado) resumen.aplicados++;
              } else {
                // Una sesión que Stripe ya dio por vencida deja de estorbar.
                if (s.ok && s.data.status === 'expired') {
                  await this.prisma.pagoColegio.updateMany({
                    where: { id: p.id, estado: 'PENDIENTE' },
                    data: { estado: 'CANCELADO' },
                  });
                }
                resumen.sinPago++;
              }
            } else {
              const t = await this.tokenDelColegio(tenantId);
              if (!t) {
                resumen.errores++;
                return;
              }
              const b = await this.fetchPasarela(
                `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(p.id)}&status=approved`,
                { headers: { Authorization: `Bearer ${t.token}` } },
              );
              const d = (await b.json().catch(() => ({}))) as {
                results?: Array<{ id: number; transaction_amount?: number; currency_id?: string }>;
              };
              const a = b.ok ? d.results?.[0] : undefined;
              if (a) {
                const r = await this.aplicarPago(p.id, {
                  montoCentavos: Math.round(Number(a.transaction_amount) * 100),
                  moneda: a.currency_id,
                  referencia: String(a.id),
                  tenantId,
                });
                if (r.aplicado) resumen.aplicados++;
              } else {
                // Preferencia vencida y sin pago aprobado: se cierra aquí también.
                if (b.ok && p.estado === 'PENDIENTE' && p.expiraEn && p.expiraEn < ahora) {
                  await this.prisma.pagoColegio.updateMany({
                    where: { id: p.id, estado: 'PENDIENTE' },
                    data: { estado: 'CANCELADO' },
                  });
                }
                resumen.sinPago++;
              }
            }
          } catch {
            resumen.errores++;
          }
        }),
      );
    }
    return resumen;
  }

  /** Lo que la familia ve de un pago suyo al volver de la pasarela. */
  async estadoDePago(tenantId: string, actor: UsuarioActual, pagoId: string) {
    const pago = await this.prisma.pagoColegio.findFirst({
      where: { id: pagoId, tenantId },
      include: { lineas: { select: { cargo: { select: { alumnoId: true } } } } },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    if (!(ROLES_COBRANZA as readonly string[]).includes(actor.rol)) {
      const permitidos = await this.colegiaturas.alumnosQuePuedePagar(tenantId, actor);
      if (
        !permitidos ||
        pago.lineas.length === 0 ||
        pago.lineas.some((l) => !permitidos.includes(l.cargo.alumnoId))
      ) {
        throw new ForbiddenException('No puedes ver este pago.');
      }
    }
    return {
      pagoId: pago.id,
      estado: pago.estado,
      montoCentavos: pago.montoCentavos,
      folio: pago.folio,
    };
  }
}
