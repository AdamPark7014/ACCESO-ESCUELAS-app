import {
  Body,
  Controller,
  Headers,
  Logger,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Publico } from '../auth/decoradores/publico.decorator';
import { NoAuditar } from '../auditoria/decoradores/auditar.decorator';
import { PagosService } from './pagos.service';

/**
 * Webhooks de pasarelas. Sin JWT: autenticación por firma.
 *
 * `@NoAuditar()` se queda, y no por descuido: esta ruta es pública y cualquiera
 * puede martillearla con avisos falsos, así que auditarla desde el interceptor
 * dejaría a un desconocido llenando la bitácora del colegio. Lo que sí queda
 * registrado son los desenlaces que importan, y los escribe `PagosService`
 * DESPUÉS de verificar la firma, con las claves `pagoswebhook.stripe` y
 * `pagoswebhook.mercadopago` —las mismas que la pantalla de bitácora ya sabe
 * traducir y que hasta ahora nunca llegaban a existir—: pago aplicado, aviso
 * repetido, cobro duplicado, cargo condonado e importe que no cuadra.
 *
 * GAP Mercado Pago: si `MERCADOPAGO_WEBHOOK_SECRET` está vacío solo se exige
 * que venga `x-signature` (presencia), sin HMAC. Lo que sostiene esa ruta
 * mientras tanto no es el header sino la consulta de vuelta a la API de MP: el
 * pago se lee de Mercado Pago con nuestro token y de ahí salen el estado, el
 * importe y el `external_reference`. Un aviso inventado no sobrevive a eso.
 */
@Publico()
@NoAuditar()
@ApiExcludeController()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('webhooks/pagos')
export class PagosWebhookController {
  private readonly logger = new Logger(PagosWebhookController.name);

  constructor(private readonly pagos: PagosService) {}

  @Post('stripe')
  async stripe(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') firma: string | undefined,
    @Body() body: { type?: string; data?: { object?: Record<string, unknown> } },
  ) {
    // `rawBody: true` en main.ts hace que `req.rawBody` exista siempre. El
    // respaldo re-serializa y por tanto casi nunca casará con la firma: falla
    // cerrado, que es la dirección correcta en la que fallar.
    const raw =
      req.rawBody ??
      Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
    this.pagos.verificarFirmaStripe(raw, firma);
    const out = await this.pagos.procesarWebhookStripe(body);
    this.logger.log(`Stripe webhook: ${JSON.stringify(out)}`);
    return out;
  }

  @Post('mercadopago')
  async mercadopago(
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body()
    body: {
      data?: { id?: string | number };
      type?: string;
      action?: string;
    },
  ) {
    this.pagos.verificarFirmaMercadoPago(headers, body.data?.id != null ? String(body.data.id) : undefined);
    const out = await this.pagos.procesarWebhookMercadoPago(body);
    this.logger.log(`MP webhook: ${JSON.stringify(out)}`);
    return out;
  }
}
