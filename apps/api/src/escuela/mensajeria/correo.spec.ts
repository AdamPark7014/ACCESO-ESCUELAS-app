import { ConfigService } from '@nestjs/config';
import { CorreoEnviador, dominioDeRemitente } from './correo';

function configDe(vars: Record<string, string>): ConfigService {
  return { get: (k: string) => vars[k] ?? '' } as unknown as ConfigService;
}

const BIEN_CONFIGURADO = {
  CORREO_PROVEEDOR: 'resend',
  CORREO_API_KEY: 're_llave_de_prueba',
  CORREO_REMITENTE: 'Colegio Xicoténcatl <avisos@acceso-escuelas.mx>',
  CORREO_DOMINIOS_VERIFICADOS: 'acceso-escuelas.mx, otro.mx',
};

const DESTINO = { tutorId: 'tu1', correo: 'madre@ejemplo.mx', nombre: 'Adriana Sánchez' };
const MENSAJE = {
  titulo: 'Boleta lista',
  cuerpo: 'Ya puedes descargar la boleta del primer periodo.',
  tipo: 'BOLETA' as const,
  plantel: 'Colegio Xicoténcatl',
};

describe('CorreoEnviador', () => {
  it('sin proveedor ni llave, el canal simplemente no existe (skipped)', async () => {
    const env = new CorreoEnviador(configDe({}));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toEqual({ ok: true, skipped: true });
    expect(env.http).not.toHaveBeenCalled();
  });

  it('modo bitácora no manda nada: es el de desarrollo', async () => {
    const env = new CorreoEnviador(configDe({ ...BIEN_CONFIGURADO, CORREO_PROVEEDOR: 'bitacora' }));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toEqual({ ok: true, skipped: true });
    expect(env.http).not.toHaveBeenCalled();
  });

  it('un proveedor desconocido falla permanente, no calla', async () => {
    const env = new CorreoEnviador(configDe({ CORREO_PROVEEDOR: 'mailchimp' }));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r.ok).toBe(false);
    expect(r.permanente).toBe(true);
    expect(r.error).toContain('mailchimp');
  });

  it('NO manda desde un dominio que no controlamos', async () => {
    const env = new CorreoEnviador(
      configDe({
        ...BIEN_CONFIGURADO,
        CORREO_REMITENTE: 'Colegio <avisos@gmail.com>',
      }),
    );
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(env.http).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
    expect(r.permanente).toBe(true);
    expect(r.error).toContain('gmail.com');
    expect(r.error).toContain('CORREO_DOMINIOS_VERIFICADOS');
  });

  it('falla cerrado si nadie declaró los dominios verificados', async () => {
    const env = new CorreoEnviador(
      configDe({ ...BIEN_CONFIGURADO, CORREO_DOMINIOS_VERIFICADOS: '' }),
    );
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(env.http).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('SPF');
  });

  it('sin correo del tutor se salta el canal, no falla', async () => {
    const env = new CorreoEnviador(configDe(BIEN_CONFIGURADO));
    env.http = jest.fn() as never;
    const r = await env.enviar({ tutorId: 'tu1', correo: null }, MENSAJE);
    expect(r).toEqual({ ok: true, skipped: true });
  });

  it('manda por Resend con Bearer, texto plano y remitente verificado', async () => {
    const http = jest.fn().mockResolvedValue({ ok: true, text: async () => '{}' });
    const env = new CorreoEnviador(
      configDe({ ...BIEN_CONFIGURADO, CORREO_RESPONDER_A: 'direccion@acceso-escuelas.mx' }),
    );
    env.http = http as never;

    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toEqual({ ok: true });

    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer re_llave_de_prueba',
    );
    const body = JSON.parse(String(init.body)) as {
      from: string;
      to: string[];
      subject: string;
      text: string;
      reply_to?: string;
    };
    expect(body.from).toBe('Colegio Xicoténcatl <avisos@acceso-escuelas.mx>');
    expect(body.to).toEqual(['madre@ejemplo.mx']);
    expect(body.subject).toBe('Boleta lista');
    expect(body.text).toContain('Hola Adriana Sánchez:');
    expect(body.text).toContain('Ya puedes descargar la boleta');
    expect(body.text).toContain('portal familia');
    expect(body.reply_to).toBe('direccion@acceso-escuelas.mx');
    // Texto plano: nada de HTML que se pueda inyectar con el nombre de un niño.
    expect(Object.keys(body)).not.toContain('html');
  });

  it('redacta CURP también en el correo', async () => {
    const http = jest.fn().mockResolvedValue({ ok: true, text: async () => '{}' });
    const env = new CorreoEnviador(configDe(BIEN_CONFIGURADO));
    env.http = http as never;
    await env.enviar(DESTINO, {
      ...MENSAJE,
      cuerpo: 'La CURP GOPA850101HDFRRN09 quedó registrada',
    });
    const body = String((http.mock.calls[0] as [string, RequestInit])[1].body);
    expect(body).not.toContain('GOPA850101HDFRRN09');
    expect(body).toContain('[redactado]');
  });

  it('un 422 del proveedor es permanente; un 500 se reintenta', async () => {
    const env = new CorreoEnviador(configDe(BIEN_CONFIGURADO));

    env.http = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 422, text: async () => 'domain not verified' }) as never;
    expect(await env.enviar(DESTINO, MENSAJE)).toMatchObject({ ok: false, permanente: true });

    env.http = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 500, text: async () => 'oops' }) as never;
    expect(await env.enviar(DESTINO, MENSAJE)).toMatchObject({ ok: false, permanente: false });
  });

  it('resend sin llave lo dice en vez de intentar', async () => {
    const env = new CorreoEnviador(
      configDe({ ...BIEN_CONFIGURADO, CORREO_API_KEY: '' }),
    );
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('CORREO_API_KEY');
  });
});

describe('dominioDeRemitente', () => {
  it('acepta la dirección desnuda y la de «Nombre <buzón>»', () => {
    expect(dominioDeRemitente('avisos@acceso-escuelas.mx')).toBe('acceso-escuelas.mx');
    expect(dominioDeRemitente('Colegio X <Avisos@Acceso-Escuelas.MX>')).toBe(
      'acceso-escuelas.mx',
    );
  });

  it('rechaza lo que no es una dirección', () => {
    expect(dominioDeRemitente('Colegio X')).toBeNull();
    expect(dominioDeRemitente('avisos@localhost')).toBeNull();
    expect(dominioDeRemitente('@acceso-escuelas.mx')).toBeNull();
  });
});

describe('CorreoEnviador con Brevo', () => {
  const BREVO = {
    CORREO_PROVEEDOR: 'brevo',
    CORREO_API_KEY: 'xkeysib-de-prueba',
    CORREO_REMITENTE: 'Colegio Xicoténcatl <avisos@acceso-escuelas.mx>',
    CORREO_DOMINIOS_VERIFICADOS: 'acceso-escuelas.mx',
  };
  const ok = () => jest.fn().mockResolvedValue({ ok: true, status: 201, text: async () => '{"messageId":"<x@brevo>"}' });

  it('manda por la API v3 con la llave en `api-key`, remitente {name,email} y texto plano', async () => {
    const env = new CorreoEnviador(configDe(BREVO));
    env.http = ok() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toEqual({ ok: true });
    const [url, init] = (env.http as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('xkeysib-de-prueba');
    expect(init.headers.Authorization).toBeUndefined();
    const cuerpo = JSON.parse(init.body);
    expect(cuerpo.sender).toEqual({ name: 'Colegio Xicoténcatl', email: 'avisos@acceso-escuelas.mx' });
    expect(cuerpo.to).toEqual([{ email: 'madre@ejemplo.mx' }]);
    expect(cuerpo.subject).toBe('Boleta lista');
    expect(cuerpo.textContent).toContain('Ya puedes descargar la boleta');
    expect(cuerpo.htmlContent).toBeUndefined();
    expect(cuerpo.replyTo).toBeUndefined();
  });

  it('CORREO_RESPONDER_A va como replyTo, con nombre o sin él', async () => {
    const env = new CorreoEnviador(configDe({ ...BREVO, CORREO_RESPONDER_A: 'Control escolar <control@acceso-escuelas.mx>' }));
    env.http = ok() as never;
    await env.enviar(DESTINO, MENSAJE);
    expect(JSON.parse((env.http as jest.Mock).mock.calls[0][1].body).replyTo).toEqual({
      name: 'Control escolar',
      email: 'control@acceso-escuelas.mx',
    });
    const env2 = new CorreoEnviador(configDe({ ...BREVO, CORREO_RESPONDER_A: 'control@acceso-escuelas.mx' }));
    env2.http = ok() as never;
    await env2.enviarTransaccional('alguien@ejemplo.mx', 'Tu invitación', 'Entra con este enlace');
    expect(JSON.parse((env2.http as jest.Mock).mock.calls[0][1].body).replyTo).toEqual({ email: 'control@acceso-escuelas.mx' });
  });

  it('un CORREO_RESPONDER_A sin dirección falla permanente y no llama a Brevo', async () => {
    const env = new CorreoEnviador(configDe({ ...BREVO, CORREO_RESPONDER_A: 'control escolar' }));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('CORREO_RESPONDER_A');
    expect(env.http).not.toHaveBeenCalled();
  });

  it('sin llave lo dice claro', async () => {
    const env = new CorreoEnviador(configDe({ ...BREVO, CORREO_API_KEY: '' }));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('CORREO_PROVEEDOR=brevo pero falta CORREO_API_KEY');
  });

  it('el dominio del remitente sigue teniendo que estar verificado', async () => {
    const env = new CorreoEnviador(configDe({ ...BREVO, CORREO_REMITENTE: 'avisos@gmail.com' }));
    env.http = jest.fn() as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(env.http).not.toHaveBeenCalled();
  });

  it('401 (llave mala) y 400 de remitente: permanentes y con el porqué', async () => {
    const env = new CorreoEnviador(configDe(BREVO));
    env.http = jest.fn().mockResolvedValue({ ok: false, status: 401, text: async () => '{"code":"unauthorized"}' }) as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('llave de Brevo');
    env.http = jest.fn().mockResolvedValue({ ok: false, status: 400, text: async () => '{"message":"sender is not valid"}' }) as never;
    const r2 = await env.enviar(DESTINO, MENSAJE);
    expect(r2).toMatchObject({ ok: false, permanente: true });
    expect(r2.error).toContain('remitente no está validado');
  });

  it('429, 5xx y red caída se reintentan (no permanentes)', async () => {
    const env = new CorreoEnviador(configDe(BREVO));
    env.http = jest.fn().mockResolvedValue({ ok: false, status: 429, text: async () => 'too many' }) as never;
    expect((await env.enviar(DESTINO, MENSAJE)).permanente).toBe(false);
    env.http = jest.fn().mockResolvedValue({ ok: false, status: 502, text: async () => '' }) as never;
    expect((await env.enviar(DESTINO, MENSAJE)).permanente).toBe(false);
    env.http = jest.fn().mockRejectedValue(new Error('ECONNRESET')) as never;
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r.ok).toBe(false);
    expect(r.permanente).toBeFalsy();
    expect(r.error).toContain('Brevo');
  });

  it('el mensaje de proveedor desconocido ya nombra a brevo', async () => {
    const env = new CorreoEnviador(configDe({ ...BREVO, CORREO_PROVEEDOR: 'sendgrid' }));
    const r = await env.enviar(DESTINO, MENSAJE);
    expect(r.error).toContain('resend, brevo, bitacora');
  });
});

describe('separarRemitente', () => {
  it('con nombre, sin nombre y con comillas', async () => {
    const { separarRemitente } = await import('./correo');
    expect(separarRemitente('Colegio <a@b.mx>')).toEqual({ name: 'Colegio', email: 'a@b.mx' });
    expect(separarRemitente('a@b.mx')).toEqual({ email: 'a@b.mx' });
    expect(separarRemitente('"Colegio, A.C." <a@b.mx>')).toEqual({ name: 'Colegio, A.C.', email: 'a@b.mx' });
  });
});
