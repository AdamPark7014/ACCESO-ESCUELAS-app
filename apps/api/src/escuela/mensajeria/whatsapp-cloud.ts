import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DestinoAviso, Enviador, MensajeAviso, ResultadoEnvio } from './puerto';
import { sanearCuerpoNotificacion } from './sanear-cuerpo';

const GRAPH = 'https://graph.facebook.com/v21.0';

@Injectable()
export class WhatsAppCloudEnviador implements Enviador {
  /** Inyectable en tests; en runtime es `fetch` global. */
  http: typeof fetch = fetch;

  constructor(private readonly config: ConfigService) {}

  private credenciales(): { token: string; phoneNumberId: string } | null {
    const token = this.config.get<string>('WHATSAPP_TOKEN')?.trim();
    const phoneNumberId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID')?.trim();
    if (!token || !phoneNumberId) return null;
    return { token, phoneNumberId };
  }

  async enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio> {
    const creds = this.credenciales();
    if (!creds) {
      return { ok: true, skipped: true };
    }

    const to = (dest.telefono ?? '').replace(/\D/g, '');
    if (!to) {
      return { ok: true, skipped: true };
    }

    const cuerpo = sanearCuerpoNotificacion(`${msg.titulo}\n${msg.cuerpo}`).slice(0, 4000);

    try {
      const res = await this.http(`${GRAPH}/${creds.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { preview_url: false, body: cuerpo },
        }),
      });

      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        return {
          ok: false,
          error: `WhatsApp HTTP ${res.status}: ${detalle.slice(0, 240)}`,
        };
      }
      return { ok: true };
    } catch (err) {
      const texto = err instanceof Error ? err.message : 'error de red';
      return { ok: false, error: texto.slice(0, 240) };
    }
  }
}
