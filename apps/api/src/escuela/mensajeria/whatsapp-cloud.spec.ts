import { ConfigService } from '@nestjs/config';
import { WhatsAppCloudEnviador } from './whatsapp-cloud';

function configDe(vars: Record<string, string>): ConfigService {
  return {
    get: (k: string) => vars[k] ?? '',
  } as unknown as ConfigService;
}

describe('WhatsAppCloudEnviador', () => {
  it('sin WHATSAPP_TOKEN ni PHONE_NUMBER_ID no pega a Graph (skipped)', async () => {
    const http = jest.fn();
    const env = new WhatsAppCloudEnviador(configDe({}));
    env.http = http as never;

    const r = await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      { titulo: 'Entrada', cuerpo: 'hola', tipo: 'ENTRADA' },
    );

    expect(r).toEqual({ ok: true, skipped: true });
    expect(http).not.toHaveBeenCalled();
  });

  it('con env hace POST a graph.facebook.com/v21.0/{id}/messages con Bearer', async () => {
    const http = jest.fn().mockResolvedValue({ ok: true, text: async () => '' });
    const env = new WhatsAppCloudEnviador(
      configDe({ WHATSAPP_TOKEN: 'tok-secreto', WHATSAPP_PHONE_NUMBER_ID: 'pn-99' }),
    );
    env.http = http as never;

    const r = await env.enviar(
      { tutorId: 'tu1', telefono: '+52 55 5000 0000' },
      { titulo: 'Entrada al plantel', cuerpo: 'Tu hijo/a Ana registró un acceso a las 07:15.', tipo: 'ENTRADA' },
    );

    expect(r).toEqual({ ok: true });
    expect(http).toHaveBeenCalledTimes(1);
    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v21.0/pn-99/messages');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok-secreto');
    const body = JSON.parse(String(init.body)) as { to: string; type: string };
    expect(body.to).toBe('525550000000');
    expect(body.type).toBe('text');
  });
});
