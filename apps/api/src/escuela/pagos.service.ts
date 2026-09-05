import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';

export type ProveedorCheckout = 'STRIPE' | 'MERCADOPAGO' | 'DEMO';

@Injectable()
export class PagosService {
  private readonly logger = new Logger(PagosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private stripeKey(): string {
    return (this.config.get<string>('STRIPE_SECRET_KEY') ?? '').trim();
  }

  private stripeWebhookSecret(): string {
    return (this.config.get<string>('STRIPE_WEBHOOK_SECRET') ?? '').trim();
  }

  private mpToken(): string {
    return (this.config.get<string>('MERCADOPAGO_ACCESS_TOKEN') ?? '').trim();
  }

  private mpWebhookSecret(): string {
    return (this.config.get<string>('MERCADOPAGO_WEBHOOK_SECRET') ?? '').trim();
  }

  private webBase(): string {
    const port = this.config.get<string>('WEB_PORT') ?? '3000';
    return (this.config.get<string>('PUBLIC_WEB_URL') ?? `http://localhost:${port}`).replace(
      /\/$/,
      '',
    );
  }

  /** DEMO si el cliente lo pide o faltan keys del proveedor elegido. */
  resolverProveedorEfectivo(solicitado: ProveedorCheckout): ProveedorCheckout {
    if (solicitado === 'DEMO') return 'DEMO';
    if (solicitado === 'STRIPE' && !this.stripeKey()) return 'DEMO';
    if (solicitado === 'MERCADOPAGO' && !this.mpToken()) return 'DEMO';
    return solicitado;
  }

  private async tutorIdEfectivo(actor: UsuarioActual): Promise<string | null> {
    if (actor.tutorId) return actor.tutorId;
    const u = await this.prisma.usuario.findUnique({
      where: { id: actor.id },
      select: { tutorId: true },
    });
    return u?.tutorId ?? null;
  }

  private async assertPuedeCheckout(
    actor: UsuarioActual,
    cargo: {
      tenantId: string;
      estado: string;
      quienPaga: string;
      alumnoId: string;
    },
  ) {
    if (cargo.estado !== 'PENDIENTE') {
      throw new BadRequestException('El cargo no está pendiente de pago');
    }
    if (actor.rol === 'TUTOR') {
      if (cargo.quienPaga !== 'FAMILIA') {
        throw new ForbiddenException('Solo puedes pagar cargos a cargo de la familia');
      }
      const tutorId = await this.tutorIdEfectivo(actor);
      if (!tutorId) throw new ForbiddenException('Tu cuenta no está ligada a un tutor');
      const relacion = await this.prisma.relacionTutorAlumno.findUnique({
        where: { tutorId_alumnoId: { tutorId, alumnoId: cargo.alumnoId } },
      });
      if (!relacion) {
        throw new ForbiddenException('No puedes pagar cargos de este alumno');
      }
      return;
    }
    const staff = ['ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'OPERADOR'];
    if (!staff.includes(actor.rol)) {
      throw new ForbiddenException('No puedes iniciar un pago');
    }
  }

  async listarCargos(tenantId: string, actor: UsuarioActual) {
    const where: { tenantId: string; alumnoId?: { in: string[] } } = { tenantId };
    if (actor.rol === 'TUTOR') {
      const tutorId = await this.tutorIdEfectivo(actor);
      if (!tutorId) return [];
      const relaciones = await this.prisma.relacionTutorAlumno.findMany({
        where: { tutorId },
        select: { alumnoId: true },
      });
      where.alumnoId = { in: relaciones.map((r) => r.alumnoId) };
    }
    return this.prisma.cargoPlataforma.findMany({
      where,
      include: {
        alumno: { include: { persona: true } },
        ciclo: true,
        intentos: { orderBy: { creadoEn: 'desc' }, take: 3 },
      },
      orderBy: { creadoEn: 'desc' },
    });
  }

  async checkout(
    tenantId: string,
    cargoId: string,
    proveedorSolicitado: ProveedorCheckout,
    actor: UsuarioActual,
  ) {
    const cargo = await this.prisma.cargoPlataforma.findFirst({
      where: { id: cargoId, tenantId },
      include: { alumno: { include: { persona: true } } },
    });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    await this.assertPuedeCheckout(actor, cargo);

    const efectivo = this.resolverProveedorEfectivo(proveedorSolicitado);

    /**
     * Una familia NUNCA puede acabar en DEMO. Comprobado en vivo antes de
     * poner esto: un tutor mandaba `{"proveedor":"DEMO"}` sobre su propio
     * cargo y el de $300 pasaba de PENDIENTE a PAGADO sin que entrara un peso.
     *
     * Y no hacía falta ni pedirlo. `resolverProveedorEfectivo` cae a DEMO
     * cuando faltan las llaves de la pasarela —decisión deliberada y con
     * prueba propia, para poder pilotar sin Stripe—, así que en un colegio
     * recién instalado, que es el estado de TODOS al principio, el botón
     * «Pagar con tarjeta» del portal saldaba el cargo solo.
     *
     * El atajo de piloto se conserva para el personal, que sabe lo que hace y
     * queda en bitácora. Para la familia se corta aquí, con dos mensajes
     * distintos porque son dos situaciones distintas: pedir la simulación es
     * usar una herramienta que no le toca; que no haya pasarela es un hueco
     * del colegio, y decírselo así le dice además qué hacer.
     */
    if (efectivo === 'DEMO' && actor.rol === 'TUTOR') {
      if (proveedorSolicitado === 'DEMO') {
        throw new ForbiddenException('Esa forma de pago no está disponible para familias');
      }
      throw new ServiceUnavailableException(
        'El colegio todavía no tiene activado el cobro en línea. Paga en administración del plantel y ellos lo registran.',
      );
    }

    if (efectivo === 'DEMO') {
      return this.checkoutDemo(tenantId, cargo);
    }
    if (efectivo === 'STRIPE') {
      return this.checkoutStripe(tenantId, cargo);
    }
    return this.checkoutMercadoPago(tenantId, cargo);
  }

  private async checkoutDemo(
    tenantId: string,
    cargo: { id: string; montoCentavos: number; moneda: string },
  ) {
    const idempotencyKey = `demo:${cargo.id}`;
    const existente = await this.prisma.pagoIntento.findUnique({
      where: { idempotencyKey },
    });
    if (existente) {
      const actualizado = await this.prisma.cargoPlataforma.update({
        where: { id: cargo.id },
        data: {
          estado: 'PAGADO',
          pagadoEn: new Date(),
        },
      });
      if (existente.estado !== 'PAGADO') {
        await this.prisma.pagoIntento.update({
          where: { id: existente.id },
          data: { estado: 'PAGADO' },
        });
      }
      return {
        modo: 'DEMO' as const,
        proveedor: 'DEMO' as const,
        intento: { ...existente, estado: 'PAGADO' },
        cargo: actualizado,
        mensaje: 'Pago DEMO idempotente: cargo ya marcado PAGADO',
      };
    }

    const [intento, cargoPagado] = await this.prisma.$transaction([
      this.prisma.pagoIntento.create({
        data: {
          tenantId,
          cargoId: cargo.id,
          proveedor: 'DEMO',
          estado: 'PAGADO',
          idempotencyKey,
          idExterno: `demo-${cargo.id}`,
        },
      }),
      this.prisma.cargoPlataforma.update({
        where: { id: cargo.id },
        data: { estado: 'PAGADO', pagadoEn: new Date() },
      }),
    ]);

    return {
      modo: 'DEMO' as const,
      proveedor: 'DEMO' as const,
      intento,
      cargo: cargoPagado,
      mensaje: 'Pago DEMO: cargo marcado PAGADO sin pasarela',
    };
  }

  private async checkoutStripe(
    tenantId: string,
    cargo: {
      id: string;
      montoCentavos: number;
      moneda: string;
      alumno: { persona: { nombre: string } | null };
    },
  ) {
    const key = this.stripeKey();
    // Nunca llamar a Stripe sin key (defensa en profundidad).
    if (!key) return this.checkoutDemo(tenantId, cargo);

    const idempotencyKey = `stripe:${cargo.id}:${randomUUID()}`;
    const intento = await this.prisma.pagoIntento.create({
      data: {
        tenantId,
        cargoId: cargo.id,
        proveedor: 'STRIPE',
        estado: 'PENDIENTE',
        idempotencyKey,
      },
    });

    const body = new URLSearchParams();
    body.set('mode', 'payment');
    body.set('success_url', `${this.webBase()}/cobranza?pago=ok&cargo=${cargo.id}`);
    body.set('cancel_url', `${this.webBase()}/cobranza?pago=cancel&cargo=${cargo.id}`);
    body.set('client_reference_id', intento.id);
    body.set('metadata[cargoId]', cargo.id);
    body.set('metadata[intentoId]', intento.id);
    body.set('metadata[tenantId]', tenantId);
    body.set('line_items[0][price_data][currency]', cargo.moneda.toLowerCase());
    body.set('line_items[0][price_data][unit_amount]', String(cargo.montoCentavos));
    body.set(
      'line_items[0][price_data][product_data][name]',
      `Acceso escuelas — ${cargo.alumno.persona?.nombre ?? cargo.id}`,
    );
    body.set('line_items[0][quantity]', '1');

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': idempotencyKey,
      },
      body,
    });
    const data = (await res.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id || !data.url) {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'FALLIDO' },
      });
      throw new BadRequestException(
        data.error?.message ?? 'Stripe rechazó la sesión de checkout',
      );
    }

    const actualizado = await this.prisma.pagoIntento.update({
      where: { id: intento.id },
      data: { idExterno: data.id },
    });

    return {
      modo: 'STRIPE' as const,
      proveedor: 'STRIPE' as const,
      intento: actualizado,
      checkoutUrl: data.url,
      mensaje: 'Sesión Stripe Checkout creada',
    };
  }

  private async checkoutMercadoPago(
    tenantId: string,
    cargo: {
      id: string;
      montoCentavos: number;
      moneda: string;
      alumno: { persona: { nombre: string } | null };
    },
  ) {
    const token = this.mpToken();
    if (!token) return this.checkoutDemo(tenantId, cargo);

    const idempotencyKey = `mp:${cargo.id}:${randomUUID()}`;
    const intento = await this.prisma.pagoIntento.create({
      data: {
        tenantId,
        cargoId: cargo.id,
        proveedor: 'MERCADOPAGO',
        estado: 'PENDIENTE',
        idempotencyKey,
      },
    });

    const payload = {
      external_reference: intento.id,
      metadata: { cargoId: cargo.id, intentoId: intento.id, tenantId },
      items: [
        {
          title: `Acceso escuelas — ${cargo.alumno.persona?.nombre ?? cargo.id}`,
          quantity: 1,
          currency_id: cargo.moneda,
          unit_price: cargo.montoCentavos / 100,
        },
      ],
      back_urls: {
        success: `${this.webBase()}/cobranza?pago=ok&cargo=${cargo.id}`,
        failure: `${this.webBase()}/cobranza?pago=fail&cargo=${cargo.id}`,
        pending: `${this.webBase()}/cobranza?pago=pending&cargo=${cargo.id}`,
      },
      auto_return: 'approved',
      notification_url: undefined as string | undefined,
    };

    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
      message?: string;
    };
    if (!res.ok || !data.id) {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'FALLIDO' },
      });
      throw new BadRequestException(data.message ?? 'Mercado Pago rechazó la preferencia');
    }

    const actualizado = await this.prisma.pagoIntento.update({
      where: { id: intento.id },
      data: { idExterno: String(data.id) },
    });

    return {
      modo: 'MERCADOPAGO' as const,
      proveedor: 'MERCADOPAGO' as const,
      intento: actualizado,
      checkoutUrl: data.init_point ?? data.sandbox_init_point,
      mensaje: 'Preferencia Mercado Pago creada',
    };
  }

  async condonar(
    tenantId: string,
    cargoId: string,
    motivo: string,
    actor: UsuarioActual,
  ) {
    const roles = ['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'];
    if (!roles.includes(actor.rol)) {
      throw new ForbiddenException('Solo ADMIN o DIRECTOR pueden condonar');
    }
    const limpio = (motivo ?? '').trim();
    if (limpio.length < 8) {
      throw new BadRequestException('El motivo de condonación debe tener al menos 8 caracteres');
    }

    const cargo = await this.prisma.cargoPlataforma.findFirst({
      where: { id: cargoId, tenantId },
    });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    if (cargo.estado === 'CONDONADO') {
      return cargo;
    }
    if (cargo.estado === 'PAGADO') {
      throw new BadRequestException('No se puede condonar un cargo ya pagado');
    }

    return this.prisma.cargoPlataforma.update({
      where: { id: cargo.id },
      data: {
        estado: 'CONDONADO',
        motivoCondonacion: limpio,
        condonadoEn: new Date(),
        condonadoPorId: actor.id,
      },
    });
  }

  async marcarIntentoPagado(intentoId: string) {
    const intento = await this.prisma.pagoIntento.findUnique({ where: { id: intentoId } });
    if (!intento) return null;
    if (intento.estado === 'PAGADO') return intento;

    const [, actualizado] = await this.prisma.$transaction([
      this.prisma.cargoPlataforma.update({
        where: { id: intento.cargoId },
        data: { estado: 'PAGADO', pagadoEn: new Date() },
      }),
      this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'PAGADO' },
      }),
    ]);
    return actualizado;
  }

  /**
   * Verifica Stripe-Signature (v1) sobre el cuerpo crudo.
   * @see https://docs.stripe.com/webhooks/signatures
   */
  verificarFirmaStripe(rawBody: Buffer | string, header: string | undefined) {
    const secret = this.stripeWebhookSecret();
    if (!secret) {
      throw new UnauthorizedException('STRIPE_WEBHOOK_SECRET no configurado');
    }
    if (!header) throw new UnauthorizedException('Falta Stripe-Signature');

    const partes = Object.fromEntries(
      header.split(',').map((p) => {
        const [k, ...rest] = p.split('=');
        return [k.trim(), rest.join('=').trim()];
      }),
    );
    const ts = partes.t;
    const v1 = partes.v1;
    if (!ts || !v1) throw new UnauthorizedException('Stripe-Signature malformada');

    const payload = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const firmado = `${ts}.${payload}`;
    const esperada = createHmac('sha256', secret).update(firmado, 'utf8').digest('hex');
    const a = Buffer.from(esperada);
    const b = Buffer.from(v1);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Firma Stripe inválida');
    }
  }

  /**
   * Si hay MERCADOPAGO_WEBHOOK_SECRET, valida HMAC x-signature (ts + v1).
   * Sin secreto: exige presencia de x-signature y deja constancia del gap en logs.
   * Gap documentado: sin secreto no se autentica el origen; solo se comprueba header.
   */
  verificarFirmaMercadoPago(
    headers: Record<string, string | string[] | undefined>,
    dataId?: string,
  ) {
    const pick = (n: string) => {
      const v = headers[n] ?? headers[n.toLowerCase()];
      return Array.isArray(v) ? v[0] : v;
    };
    const xSignature = pick('x-signature');
    const xRequestId = pick('x-request-id');
    const secret = this.mpWebhookSecret();

    if (!xSignature) {
      throw new UnauthorizedException('Falta x-signature de Mercado Pago');
    }

    if (!secret) {
      this.logger.warn(
        'GAP MERCADOPAGO: MERCADOPAGO_WEBHOOK_SECRET vacío — solo se exige x-signature presente; no hay HMAC.',
      );
      return;
    }

    const partes = Object.fromEntries(
      xSignature.split(',').map((p) => {
        const [k, ...rest] = p.split('=');
        return [k.trim(), rest.join('=').trim()];
      }),
    );
    const ts = partes.ts;
    const v1 = partes.v1;
    if (!ts || !v1) throw new UnauthorizedException('x-signature malformada');

    const manifest = `id:${dataId ?? ''};request-id:${xRequestId ?? ''};ts:${ts};`;
    const esperada = createHmac('sha256', secret).update(manifest).digest('hex');
    const a = Buffer.from(esperada);
    const b = Buffer.from(v1);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Firma Mercado Pago inválida');
    }
  }

  async procesarWebhookStripe(evento: {
    type?: string;
    data?: { object?: Record<string, unknown> };
  }) {
    const tipo = evento.type ?? '';
    const obj = evento.data?.object ?? {};
    if (
      tipo !== 'checkout.session.completed' &&
      tipo !== 'payment_intent.succeeded'
    ) {
      return { ignorado: true, tipo };
    }

    const meta = (obj.metadata ?? {}) as Record<string, string>;
    const intentoId =
      meta.intentoId ??
      (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : undefined);
    if (!intentoId) {
      this.logger.warn(`Webhook Stripe ${tipo} sin intentoId`);
      return { ignorado: true, motivo: 'sin-intento' };
    }
    const intento = await this.marcarIntentoPagado(intentoId);
    return { ok: true, intentoId: intento?.id, tipo };
  }

  async procesarWebhookMercadoPago(body: {
    data?: { id?: string | number };
    type?: string;
    action?: string;
  }) {
    const paymentId = body.data?.id;
    if (!paymentId) return { ignorado: true, motivo: 'sin-payment-id' };

    const token = this.mpToken();
    if (!token) {
      this.logger.warn('Webhook MP recibido sin MERCADOPAGO_ACCESS_TOKEN — no se consulta el pago');
      return { ignorado: true, motivo: 'sin-token' };
    }

    const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new BadRequestException('No se pudo consultar el pago en Mercado Pago');
    }
    const pago = (await res.json()) as {
      status?: string;
      external_reference?: string;
    };
    if (pago.status !== 'approved' || !pago.external_reference) {
      return { ok: false, status: pago.status };
    }
    const intento = await this.marcarIntentoPagado(pago.external_reference);
    return { ok: true, intentoId: intento?.id };
  }
}
