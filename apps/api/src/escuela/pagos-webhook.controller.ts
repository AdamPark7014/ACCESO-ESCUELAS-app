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
import type { Request } from 'express';
import { Publico } from '../auth/decoradores/publico.decorator';
import { NoAuditar } from '../auditoria/decoradores/auditar.decorator';
import { PagosService } from './pagos.service';

/**
 * Webhooks de pasarelas. Sin JWT: autenticación por firma.
 *
 * GAP Mercado Pago: si `MERCADOPAGO_WEBHOOK_SECRET` está vacío solo se exige
 * que venga `x-signature` (presencia), sin HMAC. Documentado en PLAN F3.
 */
@Publico()
@NoAuditar()
@ApiExcludeController()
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
