import { UnauthorizedException } from '@nestjs/common';
import { SoporteService } from './soporte.service';

/** «Entrar con un clic» desde la consola: un solo uso, 5 minutos, anclado al plantel. */
function montar() {
  const guardados = new Map<string, any>();
  const prisma: any = {
    tenant: { findUnique: jest.fn().mockResolvedValue({ id: 't1' }) },
    tokenAcceso: {
      create: jest.fn(async ({ data }) => {
        const fila = { id: 'tk1', usadoEn: null, ...data };
        guardados.set(data.hashToken, fila);
        return fila;
      }),
      findUnique: jest.fn(async ({ where }) => guardados.get(where.hashToken) ?? null),
      updateMany: jest.fn(async ({ where, data }) => {
        const fila = [...guardados.values()].find((f) => f.id === where.id);
        if (!fila || fila.usadoEn || fila.expiraEn <= where.expiraEn.gt) return { count: 0 };
        Object.assign(fila, data);
        return { count: 1 };
      }),
    },
    usuario: { findUnique: jest.fn().mockResolvedValue({ id: 'sa', email: 'ops@z.com', nombre: 'Ops', rol: 'SUPER_ADMIN', activo: true }) },
  };
  const jwt = { signAsync: jest.fn(async (p: unknown) => `jwt:${JSON.stringify(p)}`) };
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  return { prisma, jwt, bitacora, svc: new SoporteService(prisma, jwt as never, bitacora as never) };
}

const tokenDe = (url: string) => url.split('#token=')[1];

describe('SoporteService', () => {
  it('el enlace abre una sesión del plantel y deja bitácora con quien entró', async () => {
    const { svc, jwt, bitacora } = montar();
    const { url } = await svc.emitir('sa', 't1', 'adam@zynoratek.com', 'https://app.quillslate.com/');
    expect(url.startsWith('https://app.quillslate.com/soporte#token=')).toBe(true);
    const r = await svc.canjear(tokenDe(url));
    expect(r.usuario.tenantId).toBe('t1');
    expect(jwt.signAsync.mock.calls[0][0]).toMatchObject({ sub: 'sa', sop: { t: 't1', q: 'adam@zynoratek.com' } });
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ accion: 'consola.soporte', tenantId: 't1', detalle: { quien: 'adam@zynoratek.com' } });
  });

  it('se usa una sola vez', async () => {
    const { svc } = montar();
    const { url } = await svc.emitir('sa', 't1', 'a@b.c', 'https://x');
    await svc.canjear(tokenDe(url));
    await expect(svc.canjear(tokenDe(url))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('vence a los 5 minutos', async () => {
    const { svc } = montar();
    const ahora = new Date('2026-12-03T08:00:00Z');
    const { url } = await svc.emitir('sa', 't1', 'a@b.c', 'https://x', ahora);
    await expect(svc.canjear(tokenDe(url), {}, new Date('2026-12-03T08:06:00Z'))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('cambiar el plantel dentro del token lo invalida', async () => {
    const { svc } = montar();
    const { url } = await svc.emitir('sa', 't1', 'a@b.c', 'https://x');
    const [, azar] = tokenDe(url).split('.');
    const falso = `${Buffer.from(JSON.stringify({ t: 'otro', q: 'a@b.c' })).toString('base64url')}.${azar}`;
    await expect(svc.canjear(falso)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('si el actor ya no es SUPER_ADMIN no entra', async () => {
    const { svc, prisma } = montar();
    const { url } = await svc.emitir('sa', 't1', 'a@b.c', 'https://x');
    prisma.usuario.findUnique.mockResolvedValue({ id: 'sa', rol: 'DIRECTOR', activo: true });
    await expect(svc.canjear(tokenDe(url))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
