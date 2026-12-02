import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AccesoService, hashToken } from './acceso.service';
import { AuthService } from './auth.service';
import { INTENTOS_MAXIMOS, estaBloqueado, registrarFallo, trasFallo } from './bloqueo';

/** CUENTAS-F1 — bloqueo por intentos, recuperación e invitación (con los arreglos de la auditoría). */

const AHORA = new Date('2026-12-02T15:00:00Z');

describe('bloqueo por intentos (reglas puras)', () => {
  it('cierra la cuenta 15 minutos al quinto fallo seguido', () => {
    let e = { intentosFallidos: 0, bloqueadoHasta: null as Date | null };
    for (let i = 0; i < INTENTOS_MAXIMOS; i++) e = trasFallo(e, AHORA);
    expect(e.bloqueadoHasta?.toISOString()).toBe('2026-12-02T15:15:00.000Z');
    expect(estaBloqueado(e, AHORA)).toBe(true);
  });

  it('al vencer el bloqueo el contador empieza de cero', () => {
    const vencido = { intentosFallidos: 4, bloqueadoHasta: new Date('2026-12-02T14:00:00Z') };
    expect(trasFallo(vencido, AHORA)).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });
});

describe('registrarFallo (en la base)', () => {
  /** Simula Postgres: el incremento es atómico porque lo hace la base. */
  function base(inicial: { intentosFallidos: number; bloqueadoHasta: Date | null }) {
    const fila = { ...inicial };
    const prisma = {
      usuario: {
        updateMany: jest.fn(async ({ where, data }: { where: Record<string, any>; data: any }) => {
          const vence = where.bloqueadoHasta?.lte;
          if (vence && !(fila.bloqueadoHasta && fila.bloqueadoHasta <= vence)) return { count: 0 };
          if (where.intentosFallidos?.gte && fila.intentosFallidos < where.intentosFallidos.gte) {
            return { count: 0 };
          }
          Object.assign(fila, data);
          return { count: 1 };
        }),
        update: jest.fn(async ({ data }: { data: any }) => {
          fila.intentosFallidos += data.intentosFallidos.increment;
          return { intentosFallidos: fila.intentosFallidos };
        }),
      },
    };
    return { fila, prisma };
  }

  it('incrementa en la base (increment), no escribe un valor leído antes', async () => {
    const { prisma } = base({ intentosFallidos: 0, bloqueadoHasta: null });
    await registrarFallo(prisma, 'u1', AHORA);
    expect(prisma.usuario.update.mock.calls[0][0].data).toEqual({ intentosFallidos: { increment: 1 } });
  });

  it('una ráfaga de 10 intentos en paralelo sí cierra la cuenta', async () => {
    const { fila, prisma } = base({ intentosFallidos: 0, bloqueadoHasta: null });
    await Promise.all(Array.from({ length: 10 }, () => registrarFallo(prisma, 'u1', AHORA)));
    expect(fila.bloqueadoHasta).not.toBeNull();
  });

  it('un bloqueo vencido se limpia antes de contar', async () => {
    const { fila, prisma } = base({ intentosFallidos: 3, bloqueadoHasta: new Date('2026-12-02T14:00:00Z') });
    await registrarFallo(prisma, 'u1', AHORA);
    expect(fila).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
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
      totpActivo: false,
      ...over,
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(usuario),
        update: jest.fn().mockResolvedValue({ intentosFallidos: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const jwt = { signAsync: jest.fn().mockResolvedValue('jwt') };
    const bitacora = { registrar: jest.fn() };
    const svc = new AuthService(prisma as never, jwt as never, { get: () => '' } as never, bitacora as never);
    return { prisma, svc, bitacora };
  }

  it('una contraseña mala cuenta un fallo en la base', async () => {
    const { prisma, svc } = await armar();
    await expect(svc.login('ana@colegio.mx', 'mala')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.usuario.update.mock.calls[0][0].data).toEqual({ intentosFallidos: { increment: 1 } });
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

  it('un correo inexistente cuesta lo mismo que una cuenta real (bcrypt de verdad)', async () => {
    const { prisma, svc } = await armar();
    prisma.usuario.findUnique.mockResolvedValue(null);
    const t0 = Date.now();
    await expect(svc.login('nadie@x.mx', 'algo')).rejects.toBeInstanceOf(UnauthorizedException);
    // El señuelo viejo respondía en menos de 1 ms; un bcrypt de costo 10 tarda decenas.
    expect(Date.now() - t0).toBeGreaterThanOrEqual(15);
  });
});

describe('AccesoService', () => {
  function armar(opts: { usuario?: unknown; token?: unknown; reciente?: boolean; tomado?: number } = {}) {
    const tx = {
      tokenAcceso: { updateMany: jest.fn().mockResolvedValue({ count: opts.tomado ?? 1 }) },
      usuario: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(opts.usuario ?? null),
        findFirst: jest.fn().mockResolvedValue(opts.usuario ?? null),
      },
      tokenAcceso: {
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue(opts.reciente ? { id: 'previo' } : null),
        findUnique: jest.fn().mockResolvedValue(opts.token ?? null),
      },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const correo = { enviarTransaccional: jest.fn().mockResolvedValue({ ok: true }) };
    const config = { get: (k: string) => (k === 'PUBLIC_WEB_URL' ? 'https://colegio.mx/' : '') };
    const bitacora = { registrar: jest.fn() };
    const svc = new AccesoService(prisma as never, correo as never, config as never, bitacora as never);
    return { prisma, tx, correo, bitacora, svc };
  }
  const activa = { id: 'u1', email: 'ana@colegio.mx', nombre: 'Ana', activo: true, rol: 'DOCENTE', tenantId: 't1' };
  const token = (over: Record<string, unknown> = {}) => ({
    id: 'tk1',
    usuarioId: 'u1',
    tipo: 'RECUPERACION',
    usadoEn: null,
    expiraEn: new Date(Date.now() + 1e6),
    usuario: { ...activa },
    ...over,
  });

  it('pedir recuperación de un correo que no existe contesta igual y no manda nada', async () => {
    const { correo, svc } = armar();
    expect(await svc.solicitarRecuperacion('nadie@x.mx')).toEqual({ ok: true });
    expect(correo.enviarTransaccional).not.toHaveBeenCalled();
  });

  it('guarda solo el hash, el token va en el fragmento del enlace y queda en la bitácora', async () => {
    const { prisma, correo, bitacora, svc } = armar({ usuario: activa });
    await svc.solicitarRecuperacion('Ana@Colegio.mx');
    const guardado = prisma.tokenAcceso.create.mock.calls[0][0].data;
    const texto: string = correo.enviarTransaccional.mock.calls[0][2];
    const t = /#token=([\w-]+)/.exec(texto)![1];
    expect(guardado.hashToken).toBe(hashToken(t));
    expect(texto).toContain('https://colegio.mx/restablecer#token=');
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ tenantId: 't1', accion: 'auth.recuperar-enviado' });
  });

  it('no manda otro enlace si ya salió uno hace menos de 5 minutos', async () => {
    const { correo, svc } = armar({ usuario: activa, reciente: true });
    await svc.solicitarRecuperacion('ana@colegio.mx');
    expect(correo.enviarTransaccional).not.toHaveBeenCalled();
  });

  it('un enlace usado no sirve', async () => {
    const { svc } = armar({ token: token({ usadoEn: new Date() }) });
    await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un enlace vencido no sirve', async () => {
    const { svc } = armar({ token: token({ expiraEn: new Date(Date.now() - 1000) }) });
    await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una recuperación de una cuenta apagada no sirve', async () => {
    const { svc } = armar({ token: token({ usuario: { ...activa, activo: false } }) });
    await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('de dos canjes simultáneos solo gana uno', async () => {
    const { tx, svc } = armar({ token: token(), tomado: 0 });
    await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.usuario.update).not.toHaveBeenCalled();
  });

  it('canjear fija la contraseña, cierra sesiones, invalida los demás enlaces y no enciende la cuenta', async () => {
    const { tx, svc } = armar({
      token: token({ tipo: 'INVITACION', usuario: { ...activa, activo: false } }),
    });
    const r = await svc.fijarPassword('tok', 'contraseña-larga');
    expect(r).toEqual({ ok: true, cuentaActiva: false });
    const data = tx.usuario.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('activo');
    expect(data).toMatchObject({ intentosFallidos: 0, bloqueadoHasta: null, sesionesValidasDesde: expect.any(Date) });
    expect(tx.tokenAcceso.updateMany.mock.calls[1][0].where).toEqual({ usuarioId: 'u1', usadoEn: null });
  });

  it('invitar busca al usuario dentro del plantel', async () => {
    const { prisma, svc } = armar({ usuario: { ...activa, rol: 'DOCENTE' } });
    const admin = { id: 'a', rol: 'ADMIN', email: 'a@b.mx', tenantId: 't1' } as never;
    await svc.invitar(admin, 't1', 'u1');
    expect(prisma.usuario.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', tenantId: 't1' });
  });

  it('dirección no invita a administración', async () => {
    const { svc } = armar({ usuario: { ...activa, rol: 'ADMIN' } });
    const director = { id: 'd', rol: 'DIRECTOR', email: 'd@b.mx', tenantId: 't1' } as never;
    await expect(svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
