import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer, type Http2Server } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { PushEnviador } from './push';
import { ClienteApns, type LlaveApns } from './push-apns';
import type { ContenidoPush } from './push-comun';
import { ClienteFcm } from './push-fcm';

const AHORA = Date.parse('2026-12-28T13:46:00.000Z');
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = (k: { export: (o: { type: 'pkcs8'; format: 'pem' }) => string | Buffer }) =>
  String(k.export({ type: 'pkcs8', format: 'pem' }));

const CUENTA = { project_id: 'proyecto-de-prueba', client_email: 'prueba@ejemplo.test', private_key: pem(rsa.privateKey) };
const enBase64 = (v: string) => Buffer.from(v).toString('base64');

const AVISO: ContenidoPush = {
  titulo: 'Entrada al plantel',
  cuerpo: 'Ana Ruiz ya está en la escuela. Entró a las 07:45.',
  tipo: 'ENTRADA',
  avisoId: 'a1',
  caducaEn: new Date(AHORA + 59 * 60_000),
};
const MENSAJE = { titulo: AVISO.titulo, cuerpo: AVISO.cuerpo, tipo: AVISO.tipo };

const json = (estado: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: estado });

/** Un Google de mentiras: da el token y contesta cada envío con lo que diga `respuesta`. */
function google(respuesta: (fid: string) => Response, token: () => Response = () => json(200, { access_token: 'tk', expires_in: 3600 })) {
  const envios: { url: string; cabeceras: Record<string, string>; message: Record<string, any> }[] = [];
  const pases: string[] = [];
  const http = (async (url: string, init: RequestInit) => {
    if (String(url).includes('oauth2')) {
      pases.push(new URLSearchParams(String(init.body)).get('assertion')!);
      return token();
    }
    const { message } = JSON.parse(String(init.body));
    envios.push({ url: String(url), cabeceras: init.headers as Record<string, string>, message });
    return respuesta(message.fid);
  }) as unknown as typeof fetch;
  return { http, envios, pases };
}

describe('Android por Firebase', () => {
  it('manda por FID, con el canal de la app, vida corta y el nombre oculto en la pantalla bloqueada', async () => {
    const g = google(() => json(200, { name: 'ok' }));
    const r = await new ClienteFcm(g.http, () => AHORA).enviar(CUENTA, 'fid-1', AVISO);

    expect(r).toEqual({ estado: 'entregado' });
    expect(g.envios[0].url).toBe('https://fcm.googleapis.com/v1/projects/proyecto-de-prueba/messages:send');
    expect(g.envios[0].cabeceras.Authorization).toBe('Bearer tk');
    expect(g.envios[0].message).toEqual({
      fid: 'fid-1',
      notification: { title: AVISO.titulo, body: AVISO.cuerpo },
      data: { tipo: 'ENTRADA', avisoId: 'a1' },
      android: {
        priority: 'HIGH',
        ttl: '3540s',
        notification: { channel_id: 'avisos_escuela', tag: 'a1', visibility: 'PRIVATE' },
      },
    });
  });

  it('firma el pase de Google con la llave de la cuenta y lo reutiliza mientras vale', async () => {
    const g = google(() => json(200, {}));
    let hora = AHORA;
    const c = new ClienteFcm(g.http, () => hora);
    await c.enviar(CUENTA, 'fid-1', AVISO);
    await c.enviar(CUENTA, 'fid-2', AVISO);
    expect(g.pases).toHaveLength(1);

    const [cabeza, cuerpo, firma] = g.pases[0].split('.');
    expect(verify('RSA-SHA256', Buffer.from(`${cabeza}.${cuerpo}`), rsa.publicKey, Buffer.from(firma, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(cuerpo, 'base64url').toString())).toMatchObject({
      iss: CUENTA.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    });

    hora += 56 * 60_000;
    await c.enviar(CUENTA, 'fid-1', AVISO);
    expect(g.pases).toHaveLength(2);
  });

  it.each([
    [404, 'UNREGISTERED', 'muerto'],
    [429, 'QUOTA_EXCEEDED', 'temporal'],
    [503, 'UNAVAILABLE', 'temporal'],
    [401, 'UNAUTHENTICATED', 'temporal'],
    [403, 'SENDER_ID_MISMATCH', 'permanente'],
    [400, 'INVALID_ARGUMENT', 'permanente'],
  ])('HTTP %i %s = %s', async (estado, codigo, esperado) => {
    const g = google(() => json(estado, { error: { status: 'X', details: [{ errorCode: codigo }] } }));
    const r = await new ClienteFcm(g.http, () => AHORA).enviar(CUENTA, 'fid-1', AVISO);
    expect(r.estado).toBe(esperado);
  });

  it('una cuenta revocada es permanente; una caída de Google, temporal', async () => {
    const revocada = google(() => json(200, {}), () => json(400, { error: 'invalid_grant' }));
    expect((await new ClienteFcm(revocada.http).enviar(CUENTA, 'f', AVISO)).estado).toBe('permanente');
    const caida = google(() => json(200, {}), () => json(503, {}));
    expect((await new ClienteFcm(caida.http).enviar(CUENTA, 'f', AVISO)).estado).toBe('temporal');
  });
});

describe('iPhone por Apple (servidor HTTP/2 local)', () => {
  let servidor: Http2Server;
  let conexiones = 0;
  let respuesta: { estado: number; cuerpo?: string } = { estado: 200 };
  const vistos: { cabeceras: Record<string, unknown>; carga: any }[] = [];
  let k: LlaveApns;
  let cliente: ClienteApns;

  beforeAll(async () => {
    servidor = createServer();
    servidor.on('session', () => (conexiones += 1));
    servidor.on('stream', (flujo, cabeceras) => {
      let t = '';
      flujo.on('data', (d) => (t += d));
      flujo.on('end', () => {
        vistos.push({ cabeceras: { ...cabeceras }, carga: JSON.parse(t) });
        flujo.respond({ ':status': respuesta.estado });
        flujo.end(respuesta.cuerpo ?? '');
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    k = {
      llave: pem(ec.privateKey),
      llaveId: 'LLAVE',
      equipoId: 'EQUIPO',
      appId: 'mx.accesoescuelas.movil',
      servidor: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    };
  });
  beforeEach(() => {
    vistos.length = 0;
    respuesta = { estado: 200 };
    cliente = new ClienteApns(() => AHORA);
  });
  afterEach(() => cliente.cerrar());
  afterAll(() => new Promise((ok) => servidor.close(ok)));

  it('manda la alerta con la caducidad y la firma ES256, y usa una sola conexión', async () => {
    const antes = conexiones;
    const r = await Promise.all([cliente.enviar(k, 'aabb', AVISO), cliente.enviar(k, 'ccdd', AVISO)]);
    expect(r).toEqual([{ estado: 'entregado' }, { estado: 'entregado' }]);
    expect(conexiones - antes).toBe(1);

    const { cabeceras, carga } = vistos[0];
    expect(cabeceras).toMatchObject({
      ':path': '/3/device/aabb',
      'apns-topic': 'mx.accesoescuelas.movil',
      'apns-push-type': 'alert',
      'apns-collapse-id': 'a1',
      'apns-expiration': String(Math.floor(AVISO.caducaEn!.getTime() / 1000)),
    });
    expect(carga).toEqual({
      aps: { alert: { title: AVISO.titulo, body: AVISO.cuerpo }, sound: 'default' },
      tipo: 'ENTRADA',
      avisoId: 'a1',
    });
    const [cabeza, cuerpo, firma] = String(cabeceras.authorization).replace('bearer ', '').split('.');
    expect(
      verify('sha256', Buffer.from(`${cabeza}.${cuerpo}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url')),
    ).toBe(true);
  });

  it.each([
    [410, 'Unregistered', 'muerto'],
    [400, 'BadDeviceToken', 'muerto'],
    [400, 'DeviceTokenNotForTopic', 'permanente'],
    [403, 'InvalidProviderToken', 'permanente'],
    [403, 'ExpiredProviderToken', 'temporal'],
    [429, 'TooManyRequests', 'temporal'],
    [503, 'ServiceUnavailable', 'temporal'],
  ])('HTTP %i %s = %s', async (estado, reason, esperado) => {
    respuesta = { estado, cuerpo: JSON.stringify({ reason }) };
    expect((await cliente.enviar(k, 'aabb', AVISO)).estado).toBe(esperado);
  });

  it('sin conexión no tumba el proceso: es un fallo temporal', async () => {
    const r = await cliente.enviar({ ...k, servidor: 'http://127.0.0.1:1' }, 'aabb', AVISO);
    expect(r.estado).toBe('temporal');
  });
});

describe('PushEnviador', () => {
  const armar = (env: Record<string, string>, respuesta: (fid: string) => Response) => {
    const g = google(respuesta);
    const p = new PushEnviador({ get: (c: string) => env[c] } as never);
    p.fcm = new ClienteFcm(g.http, () => AHORA);
    return { p, g };
  };
  const conFirebase = { FCM_CUENTA_DE_SERVICIO: enBase64(JSON.stringify(CUENTA)) };
  const tel = (id: string, plataforma = 'ANDROID') => ({ id, token: `fid-${id}`, plataforma });
  const muerto = () => json(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } });

  it('sin teléfonos o sin llaves no es un fallo: sigue por otro canal', async () => {
    const { p, g } = armar({}, () => json(200, {}));
    expect(await p.enviar({ tutorId: 't' }, MENSAJE)).toEqual({ ok: true, skipped: true });
    expect(await p.enviar({ tutorId: 't', dispositivos: [tel('1'), tel('2', 'IOS')] }, MENSAJE)).toEqual({ ok: true, skipped: true });
    expect(g.envios).toHaveLength(0);
  });

  it('con que un teléfono la reciba, salió; el desinstalado se reporta', async () => {
    const { p } = armar(conFirebase, (fid) => (fid === 'fid-1' ? muerto() : json(200, {})));
    const r = await p.enviar({ tutorId: 't', dispositivos: [tel('1'), tel('2')] }, MENSAJE);
    expect(r).toEqual({ ok: true, dispositivosMuertos: ['1'] });
  });

  it('todos desinstalados = no salió, y no cuenta como fallo', async () => {
    const { p } = armar(conFirebase, muerto);
    const r = await p.enviar({ tutorId: 't', dispositivos: [tel('1')] }, MENSAJE);
    expect(r).toEqual({ ok: true, skipped: true, dispositivosMuertos: ['1'] });
  });

  it('una llave mal pegada se dice con su nombre', async () => {
    const { p } = armar({ FCM_CUENTA_DE_SERVICIO: 'no-es-json' }, () => json(200, {}));
    const r = await p.enviar({ tutorId: 't', dispositivos: [tel('1')] }, MENSAJE);
    expect(r).toMatchObject({ ok: false, permanente: true });
    expect(r.error).toContain('FCM_CUENTA_DE_SERVICIO');
  });
});
