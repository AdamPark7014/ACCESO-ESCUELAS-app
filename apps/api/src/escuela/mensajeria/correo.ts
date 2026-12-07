import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DestinoAviso, Enviador, MensajeAviso, ResultadoEnvio } from './puerto';
import { sanearCuerpoNotificacion } from './sanear-cuerpo';

const RESEND_API = 'https://api.resend.com/emails';
const BREVO_API = 'https://api.brevo.com/v3/smtp/email';

/**
 * Proveedores soportados.
 *
 * ── Por qué Resend y no SES ni Postmark ────────────────────────────────────
 * Los tres entregan bien. La diferencia real para ESTE producto:
 *
 * · **Amazon SES** es el más barato con diferencia (~$0.10 USD por millar).
 *   Cuesta dos cosas: firmar cada petición con SigV4 (no hay API con `Bearer`,
 *   y meter el SDK de AWS son ~15 MB en la imagen) y salir del *sandbox*, que
 *   es una solicitud a soporte con revisión humana. Ninguna de las dos es
 *   trabajo perdido, pero ninguna se hace el día que un colegio firma.
 * · **Postmark** tiene la mejor reputación de entrega en transaccional y una
 *   API igual de simple, pero cobra desde $15 USD/mes por 10,000 correos y no
 *   tiene capa gratuita útil para pilotar un colegio.
 * · **Resend** manda con un `POST` y un `Bearer` —igual que el adaptador de
 *   WhatsApp que ya existe, cero dependencias nuevas—, da de alta dominios por
 *   API (que es lo que hace falta para que cada colegio mande desde el suyo en
 *   un producto white-label) y su capa gratuita de 3,000 correos al mes cubre
 *   un plantel piloto entero sin factura.
 *
 * Números del caso real, 200 familias: los avisos que van por correo (boleta,
 * cobro, reunión, consentimiento) son del orden de 4,000 al mes. Resend: $20
 * USD/mes. SES: $0.40. La diferencia son ~$4,000 MXN al año contra $60,000 MXN
 * de ingreso de ese plantel: 7 %, molesto pero no decisivo con un colegio.
 * **Con cinco colegios deja de serlo y hay que migrar a SES.**
 *
 * Por eso el proveedor es una variable de entorno y no un `import`: cuando el
 * volumen lo pida, se añade `ses` aquí y no se toca nada más. `Enviador` ya
 * aísla al resto del sistema.
 *
 * `brevo` (07-12-2026) reusa la cuenta de Brevo que Zynora ya tiene para Ágora:
 * misma API con llave en la cabecera `api-key`, remitente como `{ name, email }`.
 * Las variables son las mismas (`CORREO_API_KEY` es la llave de Brevo).
 *
 * `bitacora` no manda nada: escribe en el log y devuelve `skipped`. Es el modo
 * de desarrollo y de demo, para no mandar correo real a 232 tutores de prueba.
 */
export type ProveedorCorreo = 'resend' | 'brevo' | 'bitacora';

@Injectable()
export class CorreoEnviador implements Enviador {
  private readonly logger = new Logger(CorreoEnviador.name);

  /** Inyectable en tests; en runtime es `fetch` global. */
  http: typeof fetch = fetch;

  constructor(private readonly config: ConfigService) {}

  private leer(clave: string): string {
    return (this.config.get<string>(clave) ?? '').trim();
  }

  proveedor(): ProveedorCorreo | null {
    const declarado = this.leer('CORREO_PROVEEDOR').toLowerCase();
    if (declarado === 'bitacora') return 'bitacora';
    if (declarado === 'resend') return 'resend';
    if (declarado === 'brevo') return 'brevo';
    if (declarado) return null; // valor desconocido: se trata como mal configurado
    // Sin declarar: si hay llave se asume el proveedor por omisión.
    return this.leer('CORREO_API_KEY') ? 'resend' : null;
  }

  async enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio> {
    const proveedor = this.proveedor();
    if (proveedor === null) {
      const declarado = this.leer('CORREO_PROVEEDOR');
      if (declarado) {
        return {
          ok: false,
          permanente: true,
          error: `CORREO_PROVEEDOR="${declarado}" no existe. Valores: resend, brevo, bitacora.`,
        };
      }
      // El colegio no tiene canal de correo contratado: se prueba otro canal.
      return { ok: true, skipped: true };
    }

    const para = (dest.correo ?? '').trim();
    if (!para || !para.includes('@')) {
      return { ok: true, skipped: true };
    }

    const asunto = sanearCuerpoNotificacion(msg.titulo).slice(0, 180);

    // El modo de desarrollo va antes de validar el remitente: en local no hay
    // dominio verificado y no tiene por qué haberlo.
    if (proveedor === 'bitacora') {
      this.logger.log(
        `Correo (modo bitácora, NO enviado) tutorId=${dest.tutorId} tipo=${msg.tipo} asunto=${asunto}`,
      );
      return { ok: true, skipped: true };
    }

    const remitente = this.remitenteVerificado();
    if ('error' in remitente) {
      return { ok: false, permanente: true, error: remitente.error };
    }

    return this.enviarPor(proveedor, para, remitente.valor, asunto, this.cuerpoTexto(dest, msg));
  }

  /**
   * El remitente tiene que ser un dominio que controlamos y que está
   * verificado en el proveedor con SPF y DKIM. Si no, el correo o rebota o
   * cae en spam y el colegio culpa a la plataforma —y con razón: mandar «de
   * parte de» un dominio ajeno es suplantación.
   *
   * Falla cerrado a propósito: sin `CORREO_DOMINIOS_VERIFICADOS` no se manda
   * nada. Es preferible una cola llena de FALLIDO con el motivo escrito a un
   * dominio quemado en las listas de reputación.
   */
  remitenteVerificado(): { valor: string } | { error: string } {
    const remitente = this.leer('CORREO_REMITENTE');
    if (!remitente) {
      return { error: 'Falta CORREO_REMITENTE: no hay de quién mandar el aviso.' };
    }
    const dominio = dominioDeRemitente(remitente);
    if (!dominio) {
      return { error: `CORREO_REMITENTE="${remitente}" no trae una dirección válida.` };
    }
    const verificados = this.leer('CORREO_DOMINIOS_VERIFICADOS')
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    if (verificados.length === 0) {
      return {
        error:
          'Falta CORREO_DOMINIOS_VERIFICADOS. Declara los dominios con SPF y DKIM ' +
          'dados de alta en el proveedor antes de mandar el primer correo.',
      };
    }
    if (!verificados.includes(dominio)) {
      return {
        error:
          `El remitente usa el dominio "${dominio}", que no está en ` +
          `CORREO_DOMINIOS_VERIFICADOS. No se manda correo desde un dominio que no controlamos.`,
      };
    }
    return { valor: remitente };
  }

  /**
   * Texto plano, sin HTML y sin rastreo. Un aviso escolar no necesita
   * maquetación y el texto plano no abre la puerta a inyectar marcado con el
   * nombre de un alumno. El pie dice cómo dejar de recibirlo: la preferencia
   * de canal existe y la familia tiene derecho a saberlo.
   */
  private cuerpoTexto(dest: DestinoAviso, msg: MensajeAviso): string {
    const saludo = dest.nombre ? `Hola ${sanearCuerpoNotificacion(dest.nombre)}:` : 'Hola:';
    const plantel = msg.plantel ? `\n\n— ${sanearCuerpoNotificacion(msg.plantel)}` : '';
    return [
      saludo,
      '',
      sanearCuerpoNotificacion(msg.cuerpo),
      plantel,
      '',
      'Puedes elegir por qué medio recibir cada tipo de aviso desde el portal familia.',
      'Este mensaje es automático; no respondas a esta dirección.',
    ].join('\n');
  }

  /**
   * CUENTAS-F1 — correo de cuenta (invitación, recuperación de contraseña).
   * Mismo proveedor, mismo remitente verificado y mismo modo bitácora que los
   * avisos, pero sin el pie de preferencias de la familia: no es un aviso que
   * se pueda apagar, es la única forma de entrar.
   */
  async enviarTransaccional(para: string, asunto: string, texto: string): Promise<ResultadoEnvio> {
    const proveedor = this.proveedor();
    if (proveedor === null) return { ok: false, permanente: true, error: 'No hay correo configurado.' };
    const destino = (para ?? '').trim();
    if (!destino.includes('@')) return { ok: false, permanente: true, error: 'Correo inválido.' };
    const limpio = sanearCuerpoNotificacion(asunto).slice(0, 180);
    if (proveedor === 'bitacora') {
      // Nunca se registra el texto: lleva el enlace con el token.
      this.logger.log(`Correo de cuenta (modo bitácora, NO enviado) asunto=${limpio}`);
      return { ok: true, skipped: true };
    }
    const remitente = this.remitenteVerificado();
    if ('error' in remitente) return { ok: false, permanente: true, error: remitente.error };
    return this.enviarPor(proveedor, destino, remitente.valor, limpio, texto);
  }

  private enviarPor(
    proveedor: Exclude<ProveedorCorreo, 'bitacora'>,
    para: string,
    remitente: string,
    asunto: string,
    texto: string,
  ): Promise<ResultadoEnvio> {
    return proveedor === 'brevo'
      ? this.enviarPorBrevo(para, remitente, asunto, texto)
      : this.enviarPorResend(para, remitente, asunto, texto);
  }

  /**
   * Brevo (API transaccional v3). Mismo contrato que Resend: texto plano, remitente verificado y `replyTo` si hay
   * `CORREO_RESPONDER_A`. 401 = llave mala, 400 = remitente no validado en Brevo o dirección inválida: no se
   * arreglan solos (permanente). 429 y 5xx se reintentan.
   */
  private async enviarPorBrevo(para: string, remitente: string, asunto: string, texto: string): Promise<ResultadoEnvio> {
    const llave = this.leer('CORREO_API_KEY');
    if (!llave) {
      return { ok: false, permanente: true, error: 'CORREO_PROVEEDOR=brevo pero falta CORREO_API_KEY (la llave de Brevo).' };
    }
    const sender = separarRemitente(remitente);
    const responderA = this.leer('CORREO_RESPONDER_A');
    const replyTo = responderA ? separarRemitente(responderA) : null;
    if (responderA && !replyTo?.email.includes('@')) {
      return { ok: false, permanente: true, error: `CORREO_RESPONDER_A="${responderA}" no trae una dirección válida.` };
    }
    try {
      const res = await this.http(BREVO_API, {
        method: 'POST',
        headers: { 'api-key': llave, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender,
          to: [{ email: para }],
          subject: asunto,
          textContent: texto,
          ...(replyTo ? { replyTo } : {}),
        }),
      });
      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        const porque =
          res.status === 401
            ? ' (la llave de Brevo no vale o está revocada)'
            : res.status === 400 && /sender/i.test(detalle)
              ? ' (el remitente no está validado en Brevo)'
              : '';
        return {
          ok: false,
          permanente: res.status !== 429 && res.status >= 400 && res.status < 500,
          error: `Correo (Brevo) HTTP ${res.status}${porque}: ${detalle.slice(0, 200)}`,
        };
      }
      return { ok: true };
    } catch (err) {
      const t = err instanceof Error ? err.message : 'error de red';
      return { ok: false, error: `Correo (Brevo): ${t}`.slice(0, 240) };
    }
  }

  private async enviarPorResend(
    para: string,
    remitente: string,
    asunto: string,
    texto: string,
  ): Promise<ResultadoEnvio> {
    const llave = this.leer('CORREO_API_KEY');
    if (!llave) {
      return {
        ok: false,
        permanente: true,
        error: 'CORREO_PROVEEDOR=resend pero falta CORREO_API_KEY.',
      };
    }
    const responderA = this.leer('CORREO_RESPONDER_A');

    try {
      const res = await this.http(RESEND_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${llave}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: remitente,
          to: [para],
          subject: asunto,
          text: texto,
          ...(responderA ? { reply_to: responderA } : {}),
        }),
      });

      if (!res.ok) {
        const detalle = await res.text().catch(() => '');
        return {
          ok: false,
          // 422 = dirección inválida o dominio sin verificar: no se arregla solo.
          permanente: res.status !== 429 && res.status >= 400 && res.status < 500,
          error: `Correo HTTP ${res.status}: ${detalle.slice(0, 240)}`,
        };
      }
      return { ok: true };
    } catch (err) {
      const texto = err instanceof Error ? err.message : 'error de red';
      return { ok: false, error: texto.slice(0, 240) };
    }
  }
}

/** «Colegio <avisos@dominio.mx>» → `{ name, email }`; «avisos@dominio.mx» → `{ email }` (forma de Brevo). */
export function separarRemitente(valor: string): { name?: string; email: string } {
  const con = /^\s*(.*?)\s*<\s*([^\s<>]+@[^\s<>]+)\s*>\s*$/.exec(valor);
  if (con) {
    const name = con[1]!.replace(/^"|"$/g, '').trim();
    return name ? { name, email: con[2]! } : { email: con[2]! };
  }
  return { email: valor.trim() };
}

/** Acepta «avisos@dominio.mx» y «Colegio <avisos@dominio.mx>». */
export function dominioDeRemitente(remitente: string): string | null {
  const conAngulos = /<([^>]+)>/.exec(remitente);
  const direccion = (conAngulos ? conAngulos[1] : remitente).trim();
  const arroba = direccion.lastIndexOf('@');
  if (arroba <= 0 || arroba === direccion.length - 1) return null;
  const dominio = direccion.slice(arroba + 1).toLowerCase();
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio) ? dominio : null;
}
