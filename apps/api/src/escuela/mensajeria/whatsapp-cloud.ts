import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nombresAprobados, plantillaPara, tiposConPlantilla, variablesDe } from './plantillas-whatsapp';
import type { DestinoAviso, Enviador, MensajeAviso, ResultadoEnvio } from './puerto';
import { sanearCuerpoNotificacion } from './sanear-cuerpo';

const GRAPH = 'https://graph.facebook.com/v21.0';

/**
 * WhatsApp Cloud API de Meta.
 *
 * Manda **plantillas aprobadas**, nunca texto libre. La razón está explicada
 * en `plantillas-whatsapp.ts`: fuera de la ventana de 24 horas desde el último
 * mensaje de la familia, Meta rechaza el texto libre, y un aviso escolar
 * saliente jamás cae dentro de esa ventana. Antes este adaptador mandaba
 * `type: "text"`, que con credenciales reales se pierde en silencio.
 *
 * Si un tipo de aviso no tiene plantilla, esto devuelve un fallo **permanente**
 * y con nombre. Es a propósito: es mejor que la cola diga «BOLETA no tiene
 * plantilla en Meta» a que el colegio crea que avisó.
 */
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
      // El colegio no contrató WhatsApp. No es un fallo: se prueba otro canal.
      return { ok: true, skipped: true };
    }

    const to = (dest.telefono ?? '').replace(/\D/g, '');
    if (!to) {
      return { ok: true, skipped: true };
    }

    const plantilla = plantillaPara(
      msg.tipo,
      nombresAprobados(this.config.get<string>('WHATSAPP_PLANTILLAS_APROBADAS')),
    );
    if (!plantilla) {
      return {
        ok: false,
        permanente: true,
        error:
          `WhatsApp: el tipo ${msg.tipo} no tiene plantilla aprobada en Meta. ` +
          `Fuera de la ventana de 24 h la Cloud API no acepta texto libre. ` +
          `Con plantilla: ${tiposConPlantilla().join(', ')}.`,
      };
    }

    // El saneo va antes de armar las variables: una CURP no sale del país
    // metida en el parámetro {{3}} de una plantilla.
    const saneado: MensajeAviso = {
      ...msg,
      titulo: sanearCuerpoNotificacion(msg.titulo),
      cuerpo: sanearCuerpoNotificacion(msg.cuerpo),
      alumno: msg.alumno ? sanearCuerpoNotificacion(msg.alumno) : msg.alumno,
    };
    const parametros = variablesDe(saneado).map((text) => ({ type: 'text', text }));

    try {
      const timeoutMs = Number(this.config.get('WHATSAPP_TIMEOUT_MS', 15_000)) || 15_000;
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
          type: 'template',
          template: {
            name: plantilla.nombre,
            language: { code: plantilla.idioma },
            components: [{ type: 'body', parameters: parametros }],
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        return {
          ok: false,
          permanente: esPermanenteHttp(res.status),
          error: `WhatsApp HTTP ${res.status}: ${detalle.slice(0, 240)}`,
        };
      }
      return { ok: true };
    } catch (err) {
      // Red caída, DNS, timeout: eso sí se reintenta.
      const texto = err instanceof Error ? err.message : 'error de red';
      return { ok: false, error: texto.slice(0, 240) };
    }
  }
}

/**
 * Un 400 de Meta es «tu plantilla no existe» o «ese número no tiene WhatsApp»:
 * reintentarlo cinco veces solo gasta cuota. El 429 y los 5xx sí se reintentan.
 * El 401/403 se marca permanente aunque sea un token caducado: hay que
 * arreglarlo a mano, no esperar a que se arregle solo.
 */
export function esPermanenteHttp(status: number): boolean {
  if (status === 429) return false;
  return status >= 400 && status < 500;
}
