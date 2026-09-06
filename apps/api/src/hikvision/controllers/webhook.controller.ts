import { Body, Controller, Headers, Logger, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { EventosService } from '../services/eventos.service';
import { Publico } from '../../auth/decoradores/publico.decorator';
import { NoAuditar } from '../../auditoria/decoradores/auditar.decorator';

/**
 * Receptor del push de HCT.
 *
 * Solo sirve si HCT_MODO_EVENTOS=push. Recuerda que webhook y sondeo son
 * excluyentes: no los prendas los dos "por si acaso".
 *
 * La URL debe ser HTTPS y pública. Solo se admite UNA configuración de
 * webhook por cuenta de HCT.
 */
// Público a la fuerza: quien llama es Hikvision, que no tiene nuestro JWT.
// Su autenticación es la firma HMAC de abajo, no el token.
@Publico()
// Volumen alto y origen automático: llenaría la bitácora de ruido.
@NoAuditar()
@ApiExcludeController()
@Throttle({ default: { limit: 120, ttl: 60_000 } })
@Controller('webhooks/hikvision')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly eventos: EventosService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  async recibir(@Body() cuerpo: any, @Headers() headers: Record<string, string>) {
    // ADR-0001: el modo por omisión es polling. Si alguien apunta HCT aquí
    // con el modo en polling, no procesamos — el endpoint no es un "por si
    // acaso" abierto.
    const modo = (this.config.get<string>('HCT_MODO_EVENTOS') ?? 'polling').toLowerCase();
    if (modo !== 'push') {
      throw new UnauthorizedException(
        'Webhook HCT desactivado: HCT_MODO_EVENTOS no es push (ADR-0001)',
      );
    }

    this.verificarFirma(cuerpo, headers);

    const lista = Array.isArray(cuerpo?.list) ? cuerpo.list : [cuerpo];
    let guardados = 0;
    for (const m of lista) {
      if (await this.eventos.guardarEvento(m)) guardados++;
    }

    this.logger.log(`Webhook: ${guardados}/${lista.length} eventos guardados`);
    // HCT reintenta si no ve 2xx. Responder rápido y siempre.
    return { recibidos: lista.length, guardados };
  }

  /**
   * Fail-closed: sin `HCT_WEBHOOK_SECRET` no se acepta nada. Antes solo se
   * logueaba un warn y el endpoint quedaba abierto a cualquier POST.
   */
  private verificarFirma(cuerpo: unknown, headers: Record<string, string>) {
    const secreto = this.config.get<string>('HCT_WEBHOOK_SECRET', '');
    if (!secreto) {
      this.logger.error('HCT_WEBHOOK_SECRET vacío: se rechaza el push (fail-closed).');
      throw new UnauthorizedException('Webhook HCT sin secreto configurado');
    }

    const recibida = headers['x-signature'] ?? headers['signature'] ?? '';
    if (!recibida) throw new UnauthorizedException('Falta la firma del webhook');

    const esperada = createHmac('sha256', secreto)
      .update(JSON.stringify(cuerpo))
      .digest('hex');

    const a = Buffer.from(recibida);
    const b = Buffer.from(esperada);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Firma del webhook inválida');
    }
  }
}
