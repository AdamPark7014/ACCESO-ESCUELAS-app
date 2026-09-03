/**
 * Cliente de la OpenAPI de Hik-Connect for Teams (HCT) V2.15.0 — suite mínima.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RateLimiter } from './limiter';
import { sanearParaLog } from './redact';
import { HctClient } from './client';

describe('RateLimiter HCT (5 req/s)', () => {
  it('el sexto turno espera al relleno', async () => {
    const lim = new RateLimiter(5);
    for (let i = 0; i < 5; i++) await lim.esperarTurno();
    const t1 = Date.now();
    await lim.esperarTurno();
    assert.ok(Date.now() - t1 >= 150);
  });
});

describe('sanearParaLog', () => {
  it('oculta secretKey y accessToken sin tocar el resto', () => {
    const limpio = sanearParaLog({
      areaId: 'a1',
      secretKey: 'SkRealNoDebeSalir99',
      nested: { accessToken: 'tok123456789012345', doorId: 'd1' },
    }) as Record<string, unknown>;
    assert.equal(limpio.areaId, 'a1');
    assert.equal(limpio.secretKey, '[oculto]');
    const nested = limpio.nested as Record<string, unknown>;
    assert.equal(nested.accessToken, '[oculto]');
    assert.equal(nested.doorId, 'd1');
  });
});

describe('HctClient auth y reintento', () => {
  it('autentica con AK/SK y manda Token', async () => {
    const headers: Array<Record<string, string>> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      headers.push(Object.fromEntries(new Headers(init?.headers).entries()));
      if (url.includes('/token/get')) {
        return new Response(
          JSON.stringify({
            errorCode: '0',
            data: {
              accessToken: 'tok-mono',
              expireTime: Math.floor(Date.now() / 1000) + 7 * 86400,
              areaDomain: 'https://area.ejemplo',
              userId: 'u-1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ errorCode: '0', data: { ok: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const client = new HctClient({
      serverAddress: 'https://ius.ejemplo',
      appKey: 'ak',
      secretKey: 'sk-demo-no-real-55',
      reqPorSegundo: 100,
    });
    await client.post('/api/hccgw/platform/v1/ping', {});
    assert.equal(headers[1]?.token ?? headers[1]?.Token, 'tok-mono');
  });

  it('reintenta si el token queda inválido', async () => {
    let tokens = 0;
    let pings = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/token/get')) {
        tokens++;
        return new Response(
          JSON.stringify({
            errorCode: '0',
            data: {
              accessToken: `t${tokens}`,
              expireTime: Math.floor(Date.now() / 1000) + 7 * 86400,
              areaDomain: 'https://area.ejemplo',
              userId: 'u-1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      pings++;
      if (pings === 1) {
        return new Response(
          JSON.stringify({ errorCode: 'OPEN1', message: 'invalid token' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ errorCode: '0', data: { ok: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const client = new HctClient({
      serverAddress: 'https://ius.ejemplo',
      appKey: 'ak',
      secretKey: 'sk-demo-no-real-66',
      reqPorSegundo: 100,
    });
    assert.deepEqual(await client.get('/api/hccgw/platform/v1/ping'), { ok: true });
    assert.equal(tokens, 2);
    assert.equal(pings, 2);
  });

  it('lanza HctError con errorCode y subsistema cuando HCT responde ≠ 0', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/token/get')) {
        return new Response(
          JSON.stringify({
            errorCode: '0',
            data: {
              accessToken: 'tok',
              expireTime: Math.floor(Date.now() / 1000) + 7 * 86400,
              areaDomain: 'https://area.ejemplo',
              userId: 'u-1',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ errorCode: 'VMS001', message: 'area not found' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const { HctError } = await import('./client');
    const client = new HctClient({
      serverAddress: 'https://ius.ejemplo',
      appKey: 'ak',
      secretKey: 'sk-demo-no-real-77',
      reqPorSegundo: 100,
    });
    await assert.rejects(
      () => client.get('/api/hccgw/platform/v1/ping'),
      (err: unknown) => {
        assert.ok(err instanceof HctError);
        assert.equal(err.errorCode, 'VMS001');
        assert.match(err.subsistema, /VMS/);
        return true;
      },
    );
  });
});
