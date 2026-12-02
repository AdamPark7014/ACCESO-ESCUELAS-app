import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AccesoService, hashToken } from './acceso.service';
import { AuthService } from './auth.service';
import { INTENTOS_MAXIMOS, estaBloqueado, trasFallo } from './bloqueo';

/** CUENTAS-F1 — bloqueo por intentos, recuperación e invitación. */

const AHORA = new Date('2026-12-02T15:00:00Z');

describe('bloqueo por intentos', () => {
  it('cierra la cuenta 15 minutos al quinto fallo seguido', () => {
    let e = { intentosFallidos: 0, bloqueadoHasta: null as Date | null };
    for (let i = 0; i < INTENTOS_MAXIMOS; i++) e = trasFallo(e, AHORA);
    expect(e.bloqueadoHasta?.toISOString()).toBe('2026-12-02T15:15:00.000Z');
    expect(estaBloqueado(e, AHORA)).toBe(true);
  });

  it('al vencer el bloqueo el contador empieza de cero (un fallo no lo vuelve a cerrar)', () => {
    const vencido = { intentosFallidos: 4, bloqueadoHasta: new Date('2026-12-02T14:00:00Z') };
    const e = trasFallo(vencido, AHORA);
    expect(e).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });
});

describe('login con bloqueo', () => {
  async function armar(over: Record<string, unknown> = {}) {
    const passwordHash = await bcrypt.hash('buena-contraseña', 4);
    const usuario = {
      id: 'u1',
      email: 'ana@colegio.mx',
      nombre: 'Ana',
      rol: 'DOCENTE',
      tenantId: 't1',
      tutorId: null,
      alumnoId: null,
      activo: true,
      passwordHash,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      ...over,
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(usuario),
        update: jest.fn().mockResolvedValue(usuario),
      },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('jwt') };
    const bitacora = { registrar: jest.fn() };
    const svc = new AuthService(prisma as never, jwt as never, { get: () => '' } as never, bitacora as never);
    return { prisma, svc, bitacora };
  }

  it('una contraseña mala suma un intento', async () => {
    const { prisma, svc } = await armar();
    await expect(svc.login('ana@colegio.mx', 'mala')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.usuario.update.mock.calls[0][0].data).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });

  it('con la cuenta bloqueada ni la contraseña buena entra, y se audita el motivo', async () => {
    const { svc, bitacora } = await armar({ bloqueadoHasta: new Date(Date.now() + 60_000) });
    await expect(svc.login('ana@colegio.mx', 'buena-contraseña')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(bitacora.registrar.mock.calls[0][0].detalle.motivo).toBe('cuenta-bloqueada');
  });

  it('entrar bien limpia el contador', async () => {
    const { prisma, svc } = await armar({ intentosFallidos: 3 });
    await svc.login('ana@colegio.mx', 'buena-contraseña');
    expect(prisma.usuario.update.mock.calls[0][0].data).toMatchObject({
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  });
});

describe('AccesoService', () => {
  function armar(opts: { usuario?: unknown; token?: unknown } = {}) {
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(opts.usuario ?? null),
        findFirst: jest.fn().mockResolvedValue(opts.usuario ?? null),
        update: jest.fn().mockResolvedValue({}),
      },
      tokenAcceso: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue(opts.token ?? null),
        updateMany: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const correo = { enviarTransaccional: jest.fn().mockResolvedValue({ ok: true }) };
    const config = { get: () => 'https://colegio.mx/' };
    return { prisma, correo, svc: new AccesoService(prisma as never, correo as never, config as never) };
  }

  it('pedir recuperación de un correo que no existe contesta igual y no manda nada', async () => {
    const { correo, svc } = armar();
    expect(await svc.solicitarRecuperacion('nadie@x.mx')).toEqual({ ok: true });
    expect(correo.enviarTransaccional).not.toHaveBeenCalled();
  });

  it('guarda solo el hash del token y manda el enlace en claro por correo', async () => {
    const { prisma, correo, svc } = armar({
      usuario: { id: 'u1', email: 'ana@colegio.mx', nombre: 'Ana', activo: true },
    });
    await svc.solicitarRecuperacion('Ana@Colegio.mx');
    const guardado = prisma.tokenAcceso.create.mock.calls[0][0].data;
    const texto: string = correo.enviarTransaccional.mock.calls[0][2];
    const token = /token=([\w-]+)/.exec(texto)![1];
    expect(guardado.hashToken).toBe(hashToken(token));
    expect(guardado.hashToken).not.toBe(token);
    expect(texto).toContain('https://colegio.mx/restablecer?token=');
  });

  it('un enlace vencido o usado no sirve', async () => {
    const { svc } = armar({
      token: { usuarioId: 'u1', tipo: 'RECUPERACION', usadoEn: new Date(), expiraEn: new Date(Date.now() + 1e6), usuario: { activo: true } },
    });
    await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('canjear fija la contraseña, limpia el bloqueo y no enciende una cuenta apagada', async () => {
    const { prisma, svc } = armar({
      token: { usuarioId: 'u1', tipo: 'INVITACION', usadoEn: null, expiraEn: new Date(Date.now() + 1e6), usuario: { activo: false } },
    });
    const r = await svc.fijarPassword('tok', 'contraseña-larga');
    expect(r).toEqual({ ok: true, cuentaActiva: false });
    const data = prisma.usuario.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('activo');
    expect(data).toMatchObject({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('dirección no invita a administración', async () => {
    const { svc } = armar({ usuario: { id: 'u2', email: 'a@b.mx', nombre: 'A', rol: 'ADMIN' } });
    const director = { id: 'd', rol: 'DIRECTOR', email: 'd@b.mx', tenantId: 't1' } as never;
    await expect(svc.invitar(director, 't1', 'u2')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
