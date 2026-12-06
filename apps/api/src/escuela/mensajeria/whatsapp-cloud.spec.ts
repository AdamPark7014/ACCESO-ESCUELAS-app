import { ConfigService } from '@nestjs/config';
import {
  PLANTILLAS_EN_REVISION,
  PLANTILLAS_WHATSAPP,
  nombresAprobados,
  plantillaPara,
  variableSegura,
  variablesDe,
} from './plantillas-whatsapp';
import { esPermanenteHttp, WhatsAppCloudEnviador } from './whatsapp-cloud';

function configDe(vars: Record<string, string>): ConfigService {
  return {
    get: (k: string) => vars[k] ?? '',
  } as unknown as ConfigService;
}

const CON_CREDENCIALES = {
  WHATSAPP_TOKEN: 'tok-secreto',
  WHATSAPP_PHONE_NUMBER_ID: 'pn-99',
};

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

  it('manda PLANTILLA aprobada, no texto libre: fuera de 24 h Meta lo rechaza', async () => {
    const http = jest.fn().mockResolvedValue({ ok: true, text: async () => '' });
    const env = new WhatsAppCloudEnviador(configDe(CON_CREDENCIALES));
    env.http = http as never;

    const r = await env.enviar(
      { tutorId: 'tu1', telefono: '+52 55 5000 0000' },
      {
        titulo: 'Entrada al plantel',
        cuerpo: 'Tu hijo/a Ana registró un acceso a las 07:15.',
        tipo: 'ENTRADA',
        alumno: 'Ana Ruiz',
        plantel: 'Colegio Xicoténcatl',
      },
    );

    expect(r).toEqual({ ok: true });
    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v21.0/pn-99/messages');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok-secreto');

    const body = JSON.parse(String(init.body)) as {
      to: string;
      type: string;
      template: {
        name: string;
        language: { code: string };
        components: { type: string; parameters: { type: string; text: string }[] }[];
      };
    };
    expect(body.to).toBe('525550000000');
    expect(body.type).toBe('template');
    expect(body.template.name).toBe('acceso_escuelas_entrada');
    expect(body.template.language.code).toBe('es_MX');
    expect(body.template.components[0].parameters.map((p) => p.text)).toEqual([
      'Colegio Xicoténcatl',
      'Ana Ruiz',
      'Tu hijo/a Ana registró un acceso a las 07:15.',
    ]);
  });

  it('un tipo sin plantilla falla de forma VISIBLE y permanente, no manda nada', async () => {
    const http = jest.fn();
    const env = new WhatsAppCloudEnviador(configDe(CON_CREDENCIALES));
    env.http = http as never;

    const r = await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      { titulo: 'Boleta lista', cuerpo: 'Ya puedes descargarla', tipo: 'BOLETA' },
    );

    expect(http).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
    expect(r.permanente).toBe(true);
    expect(r.error).toContain('BOLETA');
    expect(r.error).toContain('plantilla aprobada');
  });

  it('redacta CURP antes de que la variable salga hacia Meta', async () => {
    const http = jest.fn().mockResolvedValue({ ok: true, text: async () => '' });
    const env = new WhatsAppCloudEnviador(configDe(CON_CREDENCIALES));
    env.http = http as never;

    await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      {
        titulo: 'Inasistencia',
        cuerpo: 'CURP GOPA850101HDFRRN09 no registró entrada',
        tipo: 'INASISTENCIA',
      },
    );

    const body = String((http.mock.calls[0] as [string, RequestInit])[1].body);
    expect(body).not.toContain('GOPA850101HDFRRN09');
    expect(body).toContain('[redactado]');
  });

  it('un 400 de Meta es permanente; un 503 y un 429 se reintentan', async () => {
    const env = new WhatsAppCloudEnviador(configDe(CON_CREDENCIALES));

    env.http = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 400, text: async () => 'bad template' }) as never;
    const malo = await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      { titulo: 'x', cuerpo: 'y', tipo: 'INASISTENCIA' },
    );
    expect(malo).toMatchObject({ ok: false, permanente: true });
    expect(malo.error).toContain('HTTP 400');

    env.http = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 503, text: async () => 'upstream' }) as never;
    const caido = await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      { titulo: 'x', cuerpo: 'y', tipo: 'INASISTENCIA' },
    );
    expect(caido).toMatchObject({ ok: false, permanente: false });

    expect(esPermanenteHttp(429)).toBe(false);
    expect(esPermanenteHttp(401)).toBe(true);
    expect(esPermanenteHttp(500)).toBe(false);
  });

  it('una caída de red es temporal, no permanente', async () => {
    const env = new WhatsAppCloudEnviador(configDe(CON_CREDENCIALES));
    env.http = jest.fn().mockRejectedValue(new Error('ECONNRESET')) as never;
    const r = await env.enviar(
      { tutorId: 'tu1', telefono: '5215550000000' },
      { titulo: 'x', cuerpo: 'y', tipo: 'INASISTENCIA' },
    );
    expect(r).toEqual({ ok: false, error: 'ECONNRESET' });
  });
});

describe('plantillas-whatsapp', () => {
  it('aplana lo que Meta rechaza: saltos de línea, tabuladores y espacios de sobra', () => {
    expect(variableSegura('uno\ndos\tt   res')).toBe('uno dos t   res');
    expect(variableSegura('cuatro     espacios')).toBe('cuatro espacios');
    expect(variableSegura('   ')).toBe('—');
    expect(variableSegura('x'.repeat(2000)).length).toBe(900);
  });

  it('sin alumno ni plantel pone textos genéricos, nunca vacíos', () => {
    expect(variablesDe({ titulo: 't', cuerpo: 'c', tipo: 'COBRO' })).toEqual([
      'Tu colegio',
      'tu familia',
      'c',
    ]);
  });

  it('los tipos que no urgen no tienen plantilla: no valen lo que cuestan', () => {
    expect(PLANTILLAS_WHATSAPP.TAREA).toBeNull();
    expect(PLANTILLAS_WHATSAPP.CALIFICACION).toBeNull();
    expect(PLANTILLAS_WHATSAPP.BOLETA).toBeNull();
    expect(PLANTILLAS_WHATSAPP.INASISTENCIA?.nombre).toBe('acceso_escuelas_inasistencia');
    expect(PLANTILLAS_WHATSAPP.INASISTENCIA?.categoria).toBe('UTILITY');
  });

  it('toda plantilla declara sus tres variables en el mismo orden', () => {
    for (const p of Object.values(PLANTILLAS_WHATSAPP)) {
      if (!p) continue;
      expect(p.variables).toEqual(['plantel', 'alumno', 'detalle']);
      expect(p.textoParaAprobacion).toContain('{{1}}');
      expect(p.textoParaAprobacion).toContain('{{3}}');
      // Meta rechaza plantillas que empiezan o acaban con una variable.
      expect(p.textoParaAprobacion.startsWith('{{')).toBe(false);
    }
  });

  describe('inasistencia v2 (decisión de Adam, 06-12-2026)', () => {
    it('mientras Meta no la aprueba sale la de siempre', () => {
      expect(plantillaPara('INASISTENCIA')?.nombre).toBe('acceso_escuelas_inasistencia');
      expect(plantillaPara('INASISTENCIA', ['otra'])?.nombre).toBe('acceso_escuelas_inasistencia');
    });

    it('con su nombre en WHATSAPP_PLANTILLAS_APROBADAS sale la nueva', () => {
      const aprobadas = nombresAprobados(' acceso_escuelas_inasistencia_v2 , otra');
      expect(plantillaPara('INASISTENCIA', aprobadas)?.nombre).toBe('acceso_escuelas_inasistencia_v2');
      // Las demás no cambian.
      expect(plantillaPara('ENTRADA', aprobadas)?.nombre).toBe('acceso_escuelas_entrada');
    });

    it('ya no habla de «reportar la falta»: la puerta solo sabe que no hubo entrada', () => {
      const v2 = PLANTILLAS_EN_REVISION.INASISTENCIA!;
      expect(v2.textoParaAprobacion).not.toMatch(/falta/i);
      expect(v2.textoParaAprobacion).toContain('no tenemos registro de entrada de {{2}}');
      expect(v2.variables).toEqual(['plantel', 'alumno', 'detalle']);
      expect(v2.textoParaAprobacion.startsWith('{{')).toBe(false);
      expect(v2.textoParaAprobacion.endsWith('}}')).toBe(false);
    });
  });
});
