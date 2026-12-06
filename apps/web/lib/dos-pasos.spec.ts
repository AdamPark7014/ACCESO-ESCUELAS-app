/**
 * Verificación en dos pasos en la web (05-12-2026): lo que se le dice a la persona cuando el código falla, lo que
 * se guarda y lo que NO se toca (el token de sesión) cuando el segundo paso no coincide.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ErrorApi, sesion } from './api';
import {
  agruparClave,
  desafio,
  destinoSeguro,
  dosPasos,
  esCodigoRespaldoCompleto,
  formaDeCodigoRespaldo,
  mensajeDelCodigoDeLaApp,
  mensajeDelSegundoPaso,
  soloSeisNumeros,
  textoDeCodigosRespaldo,
  verificarSegundoPaso,
} from './dos-pasos';

const fetchOriginal = globalThis.fetch;
const local = new Map<string, string>();
const deSesion = new Map<string, string>();
const almacen = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, v),
  removeItem: (k: string) => void m.delete(k),
});
(globalThis as any).localStorage = almacen(local);
(globalThis as any).window = { sessionStorage: almacen(deSesion) };

let peticiones: Array<{ url: string; init?: RequestInit }> = [];
function responder(status: number, cuerpo: unknown) {
  peticiones = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    peticiones.push({ url, init });
    return new Response(JSON.stringify(cuerpo), { status });
  }) as typeof fetch;
}

beforeEach(() => {
  local.clear();
  deSesion.clear();
});
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe('lo que se escribe en los campos', () => {
  it('el código de la app: solo números, seis, aunque peguen «123 456» o «123-456»', () => {
    assert.equal(soloSeisNumeros('123 456'), '123456');
    assert.equal(soloSeisNumeros('12a3-456789'), '123456');
    assert.equal(soloSeisNumeros(''), '');
  });

  it('la clave para teclear a mano sale en bloques de cuatro, sin dejar un espacio al final', () => {
    assert.equal(agruparClave('ABCDEFGHIJKLMNOP'), 'ABCD EFGH IJKL MNOP');
    assert.equal(agruparClave('ABCDEFGHIJ'), 'ABCD EFGH IJ');
    assert.equal(agruparClave('ABCD'), 'ABCD');
    assert.equal(agruparClave('abcd efgh'), 'abcd efgh');
  });

  it('el código de respaldo se pone en forma mientras se teclea: mayúsculas, guion en medio, nada de símbolos', () => {
    assert.equal(formaDeCodigoRespaldo('k7m2p'), 'K7M2P');
    assert.equal(formaDeCodigoRespaldo('k7m2p9xq4t'), 'K7M2P-9XQ4T');
    assert.equal(formaDeCodigoRespaldo(' k7m2p - 9xq4t '), 'K7M2P-9XQ4T');
    assert.equal(formaDeCodigoRespaldo('K7M2P-9XQ4TZZZ'), 'K7M2P-9XQ4T');
    assert.equal(esCodigoRespaldoCompleto('k7m2p9xq4t'), true);
    assert.equal(esCodigoRespaldoCompleto('k7m2p9xq4'), false);
    assert.equal(esCodigoRespaldoCompleto(''), false);
  });

  it('el archivo de códigos dice de qué cuenta son, que sirven una vez y los numera', () => {
    const t = textoDeCodigosRespaldo(['AAAAA-BBBBB', 'CCCCC-DDDDD'], 'dir@colegio.mx', new Date('2026-12-05T12:00:00Z'));
    assert.match(t, /Cuenta: dir@colegio\.mx/);
    assert.match(t, /UNA vez/);
    assert.match(t, / 1\.  AAAAA-BBBBB/);
    assert.match(t, / 2\.  CCCCC-DDDDD/);
    assert.match(t, /diciembre de 2026/);
    // lo abre el Bloc de notas de Windows: renglones con CRLF
    assert.ok(t.includes('\r\n'));
  });
});

describe('a dónde se vuelve después del segundo paso', () => {
  it('solo a una ruta de este sitio y que pida sesión: nada de otros dominios ni de pantallas públicas', () => {
    assert.equal(destinoSeguro('/usuarios'), '/usuarios');
    assert.equal(destinoSeguro('/cobranza?mes=2026-12#top'), '/cobranza?mes=2026-12#top');
    for (const mal of ['//otro.com', 'https://otro.com', 'javascript:alert(1)', '/\\otro.com', '/a\nb', '/verificar', '/olvide?x=1', '', null, undefined, '/' + 'x'.repeat(400)]) {
      assert.equal(destinoSeguro(mal as string), '/', String(mal));
    }
  });

  it('el desafío y el destino viajan juntos y se borran juntos', () => {
    desafio.guardar('jwt-del-desafio', '/usuarios');
    assert.equal(desafio.leer(), 'jwt-del-desafio');
    assert.equal(desafio.destino(), '/usuarios');
    desafio.borrar();
    assert.equal(desafio.leer(), null);
    assert.equal(desafio.destino(), '/');
  });

  it('un destino malo guardado a mano no sobrevive: se lee como «/»', () => {
    desafio.guardar('x', '//otro.com');
    assert.equal(desafio.destino(), '/');
  });
});

describe('qué se le dice a la persona cuando el segundo paso falla', () => {
  const e = (status: number, mensaje: string) => new ErrorApi(status, mensaje);

  it('un número que no coincide: lo dice sin culparla y sin cerrar nada', () => {
    const r = mensajeDelSegundoPaso(e(401, 'Código incorrecto'), false);
    assert.match(r.texto, /no coincide/);
    assert.equal(r.desafioVencido, false);
  });

  it('un código de respaldo malo o ya usado: dice que sirve una sola vez', () => {
    const r = mensajeDelSegundoPaso(e(401, 'Código de respaldo incorrecto o ya usado'), true);
    assert.match(r.texto, /una sola vez/);
    assert.equal(r.desafioVencido, false);
  });

  it('pasaron los 5 minutos: hay que volver a escribir el correo, y se avisa para que la pantalla regrese al inicio', () => {
    for (const m of ['El desafío venció. Vuelve a entrar.', 'Desafío inválido']) {
      const r = mensajeDelSegundoPaso(e(401, m), false);
      assert.equal(r.desafioVencido, true, m);
      assert.match(r.texto, /5 minutos/);
    }
  });

  it('cuenta bloqueada por intentos (403) y freno por IP (429), cada uno con su texto', () => {
    assert.match(mensajeDelSegundoPaso(e(403, 'La cuenta está bloqueada unos minutos por intentos fallidos.'), false).texto, /bloqueada/);
    assert.match(mensajeDelSegundoPaso(e(429, 'ThrottlerException'), false).texto, /Demasiados intentos/);
  });

  it('sin red o cualquier otra cosa: pide revisar la conexión', () => {
    assert.match(mensajeDelSegundoPaso(new TypeError('fetch failed'), false).texto, /conexión/);
    assert.match(mensajeDelSegundoPaso(e(500, 'x'), false).texto, /conexión/);
  });
});

describe('qué se le dice cuando el código de la app falla al activar o al pedir códigos nuevos', () => {
  it('con el motivo del servidor, el bloqueo o el freno; lo desconocido se deja a la pantalla de errores', () => {
    assert.equal(
      mensajeDelCodigoDeLaApp(new ErrorApi(400, 'El código no coincide. Revisa la hora del teléfono y vuelve a intentar.')),
      'El código no coincide. Revisa la hora del teléfono y vuelve a intentar.',
    );
    assert.match(mensajeDelCodigoDeLaApp(new ErrorApi(403, 'La cuenta está bloqueada unos minutos por intentos fallidos.')) ?? '', /bloqueada/);
    assert.match(mensajeDelCodigoDeLaApp(new ErrorApi(429, 'ThrottlerException')) ?? '', /Demasiados intentos/);
    assert.equal(mensajeDelCodigoDeLaApp(new ErrorApi(500, 'x')), null);
    assert.equal(mensajeDelCodigoDeLaApp(new TypeError('fetch failed')), null);
  });
});

describe('el cliente de la API', () => {
  it('verificar: manda el desafío con el código y devuelve el token SIN guardarlo (lo decide la pantalla)', async () => {
    responder(200, { accessToken: 'tok-nuevo', usuario: { id: 'u1' }, respaldoRestantes: 7 });
    const r = await verificarSegundoPaso('jwt-desafio', { respaldo: 'K7M2P-9XQ4T' });
    assert.equal(r.accessToken, 'tok-nuevo');
    assert.equal(r.respaldoRestantes, 7);
    assert.match(peticiones[0]!.url, /\/auth\/2fa\/verificar$/);
    assert.deepEqual(JSON.parse(String(peticiones[0]!.init?.body)), { desafio: 'jwt-desafio', respaldo: 'K7M2P-9XQ4T' });
    assert.equal(sesion.token(), null);
  });

  it('verificar: un 401 es «ese código no coincide», no «tu sesión expiró»: no borra el token ni lanza NoAutenticado', async () => {
    sesion.guardar('token-de-otra-pestaña');
    responder(401, { statusCode: 401, message: 'Código incorrecto' });
    const err = await verificarSegundoPaso('jwt', { codigo: '123456' }).catch((x) => x);
    assert.ok(err instanceof ErrorApi);
    assert.equal(err.status, 401);
    assert.equal(err.message, 'Código incorrecto');
    assert.equal(sesion.token(), 'token-de-otra-pestaña');
  });

  it('activar: guarda el token NUEVO (el alta cierra las demás sesiones y la anterior ya no sirve) y entrega los códigos', async () => {
    sesion.guardar('token-viejo');
    responder(200, { activo: true, codigosRespaldo: ['AAAAA-BBBBB'], accessToken: 'token-renovado' });
    const r = await dosPasos.confirmar('123456');
    assert.deepEqual(r, { codigosRespaldo: ['AAAAA-BBBBB'] });
    assert.equal(sesion.token(), 'token-renovado');
    assert.deepEqual(JSON.parse(String(peticiones[0]!.init?.body)), { codigo: '123456' });
  });

  it('activar con un código malo: no cambia el token', async () => {
    sesion.guardar('token-viejo');
    responder(400, { message: 'El código no coincide. Revisa la hora del teléfono y vuelve a intentar.' });
    await assert.rejects(() => dosPasos.confirmar('000000'), /no coincide/);
    assert.equal(sesion.token(), 'token-viejo');
  });

  it('restablecer la de otra cuenta: POST al plantel y a la persona, con el motivo', async () => {
    sesion.guardar('t');
    responder(200, { ok: true });
    await dosPasos.restablecerDeOtra('plantel-1', 'usr-9', 'Perdió su teléfono.');
    assert.match(peticiones[0]!.url, /\/tenants\/plantel-1\/usuarios\/usr-9\/dos-pasos\/restablecer$/);
    assert.equal(peticiones[0]!.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(peticiones[0]!.init?.body)), { motivo: 'Perdió su teléfono.' });
  });
});
