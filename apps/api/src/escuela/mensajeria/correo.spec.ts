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
