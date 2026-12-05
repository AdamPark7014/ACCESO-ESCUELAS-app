import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AccesoService, enmascarar, hashToken } from './acceso.service';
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
  function armar(
    opts: {
      usuario?: unknown;
      token?: unknown;
      reciente?: boolean;
      tomado?: number;
      correo?: unknown;
      lote?: unknown[];
      elegibles?: number;
      /** Cuántas cuentas sin estrenar ya recibieron una invitación en la última hora. */
      yaInvitadas?: number;
    } = {},
  ) {
    const tx = {
      tokenAcceso: {
        updateMany: jest.fn().mockResolvedValue({ count: opts.tomado ?? 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
      usuario: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(opts.usuario ?? null),
        findFirst: jest.fn().mockResolvedValue(opts.usuario ?? null),
        findMany: jest.fn().mockResolvedValue(opts.lote ?? []),
        // dos cuentas distintas: las que faltan por invitar y las que ya recibieron una en la última hora
        count: jest.fn(async ({ where }: { where: { tokensAcceso?: { some?: unknown } } }) =>
          where.tokensAcceso?.some ? (opts.yaInvitadas ?? 0) : (opts.elegibles ?? (opts.lote ?? []).length),
        ),
      },
      tokenAcceso: {
        findFirst: jest.fn().mockResolvedValue(opts.reciente ? { id: 'previo' } : null),
        findUnique: jest.fn().mockResolvedValue(opts.token ?? null),
      },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const correo = {
      enviarTransaccional: jest.fn().mockResolvedValue(opts.correo ?? { ok: true }),
    };
    const config = { get: (k: string) => (k === 'PUBLIC_WEB_URL' ? 'https://colegio.mx/' : '') };
    const bitacora = { registrar: jest.fn() };
    const svc = new AccesoService(prisma as never, correo as never, config as never, bitacora as never);
    return { prisma, tx, correo, bitacora, svc };
  }
  const activa = { id: 'u1', email: 'ana@colegio.mx', nombre: 'Ana', activo: true, rol: 'DOCENTE', tenantId: 't1' };
  const admin = { id: 'adm', rol: 'ADMIN', email: 'adm@colegio.mx', tenantId: 't1' } as never;
  const token = (over: Record<string, unknown> = {}) => ({
    id: 'tk1',
    usuarioId: 'u1',
    tipo: 'RECUPERACION',
    usadoEn: null,
    expiraEn: new Date(Date.now() + 1e6),
    usuario: { ...activa },
    ...over,
  });

  describe('olvidé mi contraseña', () => {
    it('contesta EXACTAMENTE lo mismo exista o no la cuenta, esté activa o no, o se haya pedido hace un momento', async () => {
      const inexistente = await armar().svc.solicitarRecuperacion('nadie@x.mx');
      const sinCorreo = await armar().svc.solicitarRecuperacion('');
      const apagada = await armar({ usuario: { ...activa, activo: false } }).svc.solicitarRecuperacion('ana@colegio.mx');
      const reciente = await armar({ usuario: activa, reciente: true }).svc.solicitarRecuperacion('ana@colegio.mx');
      const conCuenta = armar({ usuario: activa });
      const real = await conCuenta.svc.solicitarRecuperacion('ana@colegio.mx');
      await conCuenta.svc.esperarPendientes();
      for (const r of [sinCorreo, apagada, reciente, real]) {
        expect(JSON.stringify(r)).toBe(JSON.stringify(inexistente));
      }
      expect(inexistente).toEqual({ ok: true });
    });

    it('pedir recuperación de un correo que no existe no manda nada ni crea enlaces', async () => {
      const { correo, tx, svc } = armar();
      expect(await svc.solicitarRecuperacion('nadie@x.mx')).toEqual({ ok: true });
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
      expect(tx.tokenAcceso.create).not.toHaveBeenCalled();
    });

    it('guarda solo el hash, el token va en el fragmento del enlace y queda en la bitácora', async () => {
      const { tx, correo, bitacora, svc } = armar({ usuario: activa });
      await svc.solicitarRecuperacion('Ana@Colegio.mx');
      await svc.esperarPendientes();
      const guardado = tx.tokenAcceso.create.mock.calls[0][0].data;
      const texto: string = correo.enviarTransaccional.mock.calls[0][2];
      const t = /#token=([\w-]+)/.exec(texto)![1];
      expect(guardado.hashToken).toBe(hashToken(t));
      expect(guardado.hashToken).not.toContain(t);
      expect(JSON.stringify(tx.tokenAcceso.create.mock.calls)).not.toContain(t);
      expect(texto).toContain('https://colegio.mx/restablecer#token=');
      // vence a los 30 minutos
      expect(guardado.expiraEn.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60_000);
      expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ tenantId: 't1', accion: 'auth.recuperar-enviado' });
    });

    it('mandar un enlace nuevo cierra el que seguía vivo: solo el último sirve', async () => {
      const { tx, svc } = armar({ usuario: activa });
      await svc.solicitarRecuperacion('ana@colegio.mx');
      await svc.esperarPendientes();
      expect(tx.tokenAcceso.updateMany.mock.calls[0][0].where).toEqual({
        usuarioId: 'u1',
        tipo: 'RECUPERACION',
        usadoEn: null,
      });
      // y el cierre ocurre antes de crear el nuevo
      const cierre = tx.tokenAcceso.updateMany.mock.invocationCallOrder[0];
      const alta = tx.tokenAcceso.create.mock.invocationCallOrder[0];
      expect(cierre).toBeLessThan(alta);
    });

    it('no manda otro enlace si ya salió uno hace menos de 5 minutos', async () => {
      const { correo, svc } = armar({ usuario: activa, reciente: true });
      await svc.solicitarRecuperacion('ana@colegio.mx');
      await svc.esperarPendientes();
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
    });

    it('la respuesta sale sin esperar el enlace, la bitácora ni el correo: el tiempo no delata si la cuenta existe', async () => {
      const { correo, tx, svc } = armar({ usuario: activa });
      let soltar!: () => void;
      correo.enviarTransaccional.mockReturnValueOnce(new Promise((r) => (soltar = () => r({ ok: true }))));
      // el correo queda colgado y aun así la respuesta llega
      expect(await svc.solicitarRecuperacion('ana@colegio.mx')).toEqual({ ok: true });
      soltar();
      await svc.esperarPendientes();
      expect(tx.tokenAcceso.create).toHaveBeenCalledTimes(1);
      expect(correo.enviarTransaccional).toHaveBeenCalledTimes(1);
    });

    it('al apagar el servidor espera los envíos en curso: un despliegue no deja un enlace emitido sin correo', async () => {
      const { correo, svc } = armar({ usuario: activa });
      let soltar!: () => void;
      correo.enviarTransaccional.mockReturnValueOnce(new Promise((r) => (soltar = () => r({ ok: true }))));
      await svc.solicitarRecuperacion('ana@colegio.mx');
      let termino = false;
      const apagado = svc.onModuleDestroy().then(() => (termino = true));
      await new Promise((r) => setImmediate(r));
      expect(termino).toBe(false); // sigue esperando al correo
      soltar();
      await apagado;
      expect(correo.enviarTransaccional).toHaveBeenCalledTimes(1);
    });

    it('el apagado no se cuelga por un correo que nunca contesta: espera hasta el tope y sigue', async () => {
      const { correo, svc } = armar({ usuario: activa });
      correo.enviarTransaccional.mockReturnValueOnce(new Promise(() => undefined));
      await svc.solicitarRecuperacion('ana@colegio.mx');
      const inicio = Date.now();
      await svc.esperarPendientes(60);
      expect(Date.now() - inicio).toBeLessThan(2_000);
    });

    it('si el trabajo de fondo falla (sin PUBLIC_WEB_URL, proveedor caído) la respuesta sigue igual y no se cae el proceso', async () => {
      const caido = armar({ usuario: activa });
      caido.correo.enviarTransaccional.mockRejectedValueOnce(new Error('proveedor caído'));
      expect(await caido.svc.solicitarRecuperacion('ana@colegio.mx')).toEqual({ ok: true });
      await expect(caido.svc.esperarPendientes()).resolves.toBeUndefined();
    });
  });

  describe('elegir la contraseña con un enlace', () => {
    it('el enlace de soporte de la consola no se anuncia ni fija contraseñas: no es de invitación ni de recuperación', async () => {
      const { tx, svc } = armar({ token: token({ tipo: 'SOPORTE' }) });
      expect(await svc.comprobarEnlace('tok')).toEqual({ valido: false });
      await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.usuario.update).not.toHaveBeenCalled();
    });

    it('un enlace usado no sirve', async () => {
      const { svc } = armar({ token: token({ usadoEn: new Date() }) });
      await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('un enlace vencido no sirve', async () => {
      const { svc } = armar({ token: token({ expiraEn: new Date(Date.now() - 1000) }) });
      await expect(svc.fijarPassword('tok', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('un enlace que no existe no sirve', async () => {
      const { svc } = armar();
      await expect(svc.fijarPassword('inventado', 'contraseña-larga')).rejects.toBeInstanceOf(BadRequestException);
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

    it('la contraseña corta o igual al correo se rechaza sin gastar el enlace', async () => {
      const { tx, svc } = armar({ token: token() });
      await expect(svc.fijarPassword('tok', 'corta')).rejects.toBeInstanceOf(BadRequestException);
      await expect(svc.fijarPassword('tok', 'Ana@Colegio.mx')).rejects.toThrow(/tu correo/);
      expect(tx.tokenAcceso.updateMany).not.toHaveBeenCalled();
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

    it('canjear anota en la bitácora cuál de las dos vías fue', async () => {
      const a = armar({ token: token({ tipo: 'INVITACION' }) });
      await a.svc.fijarPassword('tok', 'contraseña-larga');
      expect(a.bitacora.registrar.mock.calls[0][0].accion).toBe('auth.invitacion-aceptada');
      const b = armar({ token: token() });
      await b.svc.fijarPassword('tok', 'contraseña-larga');
      expect(b.bitacora.registrar.mock.calls[0][0].accion).toBe('auth.password-restablecida');
    });
  });

  describe('comprobar un enlace antes de pedir la contraseña', () => {
    it('uno vigente dice de qué es, para quién y enmascara el correo', async () => {
      const { svc } = armar({ token: token({ tipo: 'INVITACION' }) });
      expect(await svc.comprobarEnlace('tok')).toEqual({
        valido: true,
        tipo: 'INVITACION',
        nombre: 'Ana',
        correo: 'a**@colegio.mx',
      });
    });

    it('todo lo que no sirve contesta lo mismo: no existe, usado, vencido, cuenta apagada', async () => {
      const respuestas = await Promise.all([
        armar().svc.comprobarEnlace('inventado'),
        armar().svc.comprobarEnlace(''),
        armar({ token: token({ usadoEn: new Date() }) }).svc.comprobarEnlace('tok'),
        armar({ token: token({ expiraEn: new Date(Date.now() - 1) }) }).svc.comprobarEnlace('tok'),
        armar({ token: token({ usuario: { ...activa, activo: false } }) }).svc.comprobarEnlace('tok'),
      ]);
      for (const r of respuestas) expect(r).toEqual({ valido: false });
    });

    it('enmascara el correo sin entregarlo', () => {
      expect(enmascarar('ana@colegio.mx')).toBe('a**@colegio.mx');
      expect(enmascarar('maria.fernanda.lopez@colegio.mx')).toBe('m******@colegio.mx');
      expect(enmascarar('sin-arroba')).toBe('***');
    });
  });

  describe('invitar y reenviar', () => {
    it('busca al usuario dentro del plantel', async () => {
      const { prisma, svc } = armar({ usuario: { ...activa, rol: 'DOCENTE' } });
      await svc.invitar(admin, 't1', 'u1');
      expect(prisma.usuario.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', tenantId: 't1' });
    });

    it('dirección no invita a administración', async () => {
      const { svc } = armar({ usuario: { ...activa, rol: 'ADMIN' } });
      const director = { id: 'd', rol: 'DIRECTOR', email: 'd@b.mx', tenantId: 't1' } as never;
      await expect(svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    describe('una dirección con nivel o carrera (decisión a, 05-12-2026)', () => {
      const director = { id: 'd', rol: 'DIRECTOR', email: 'd@b.mx', tenantId: 't1' } as never;
      const NIVEL_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];

      /** `armar` más lo que lee el recorte: alcance, familia del tutor, ficha del alumno y clases del maestro. */
      function armarDireccion(
        usuario: Record<string, unknown>,
        base: { alcance?: unknown[]; hijos?: [number, number]; alumnoNivel?: string; clases?: number } = {},
      ) {
        const r = armar({ usuario });
        const [hijos, dentro] = base.hijos ?? [1, 1];
        Object.assign(r.prisma, {
          asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(base.alcance ?? NIVEL_PRIMARIA) },
          tutor: { findFirst: jest.fn().mockResolvedValue({ familiaId: 'f1' }) },
          alumno: {
            count: jest.fn().mockResolvedValueOnce(hijos).mockResolvedValueOnce(dentro),
            findFirst: jest.fn().mockResolvedValue({ nivel: base.alumnoNivel ?? 'PRIMARIA', grupo: null }),
          },
          docenteCurso: { count: jest.fn().mockResolvedValue(base.clases ?? 0) },
          curso: { count: jest.fn().mockResolvedValue(0) },
        });
        return r;
      }

      it('manda la invitación a la familia cuyos hijos están todos en su recorte', async () => {
        const { svc, correo } = armarDireccion({ ...activa, rol: 'TUTOR', tutorId: 'tu1' });
        await svc.invitar(director, 't1', 'u1');
        expect(correo.enviarTransaccional).toHaveBeenCalledTimes(1);
      });

      it('no se la manda a una familia con un hijo de otro nivel: el adulto los ve a todos', async () => {
        const { svc, correo } = armarDireccion({ ...activa, rol: 'TUTOR', tutorId: 'tu1' }, { hijos: [2, 1] });
        await expect(svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
        expect(correo.enviarTransaccional).not.toHaveBeenCalled();
      });

      it('alumno de su nivel sí; de otro nivel, no', async () => {
        const dentro = armarDireccion({ ...activa, rol: 'ALUMNO', alumnoId: 'a1' });
        await dentro.svc.invitar(director, 't1', 'u1');
        expect(dentro.correo.enviarTransaccional).toHaveBeenCalledTimes(1);
        const fuera = armarDireccion({ ...activa, rol: 'ALUMNO', alumnoId: 'a1' }, { alumnoNivel: 'SECUNDARIA' });
        await expect(fuera.svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
        expect(fuera.correo.enviarTransaccional).not.toHaveBeenCalled();
      });

      it('maestro con clases en sus grupos sí; sin ninguna, no', async () => {
        const con = armarDireccion({ ...activa, rol: 'DOCENTE' }, { clases: 2 });
        await con.svc.invitar(director, 't1', 'u1');
        expect(con.correo.enviarTransaccional).toHaveBeenCalledTimes(1);
        const sin = armarDireccion({ ...activa, rol: 'DOCENTE' }, { clases: 0 });
        await expect(sin.svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
      });

      it('el personal de todo el plantel (rectoría, caja…) lo invita administración, no ella', async () => {
        for (const rol of ['RECTOR', 'CAJA', 'PREFECTO', 'DIRECTOR']) {
          const r = armarDireccion({ ...activa, rol });
          await expect(r.svc.invitar(director, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
          expect(r.correo.enviarTransaccional).not.toHaveBeenCalled();
        }
      });

      it('sin nivel ni carrera no invita a nadie, y se niega antes de sondear el estado de la cuenta', async () => {
        const r = armarDireccion({ ...activa, rol: 'DOCENTE', activo: false }, { alcance: [] });
        const e = await r.svc.invitar(director, 't1', 'u1').catch((x: unknown) => x);
        expect(e).toBeInstanceOf(ForbiddenException);
        expect((e as ForbiddenException).message).toMatch(/todavía no tiene un nivel o carrera/i);
      });

      it('rectoría (entra «como» dirección) y administración invitan a cualquiera sin leer alcances', async () => {
        const rector = { id: 'r', rol: 'DIRECTOR', rolReal: 'RECTOR', email: 'r@b.mx', tenantId: 't1' } as never;
        // Cada quien con su propia cuenta de prueba: la segunda invitación a la misma cuenta toparía con el límite por hora.
        for (const quien of [rector, admin]) {
          const r = armarDireccion({ ...activa, rol: 'CAJA' });
          await r.svc.invitar(quien, 't1', 'u1');
          expect(r.correo.enviarTransaccional).toHaveBeenCalled();
          expect(
            (r.prisma as never as { asignacionDeAlcance: { findMany: jest.Mock } }).asignacionDeAlcance.findMany,
          ).not.toHaveBeenCalled();
        }
      });
    });

    it('nadie invita a un superadministrador', async () => {
      const { svc } = armar({ usuario: { ...activa, rol: 'SUPER_ADMIN' } });
      await expect(svc.invitar(admin, 't1', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('no invita a una cuenta desactivada: el enlace no abriría nada', async () => {
      const { svc, correo } = armar({ usuario: { ...activa, activo: false } });
      await expect(svc.invitar(admin, 't1', 'u1')).rejects.toBeInstanceOf(BadRequestException);
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
    });

    it('un reenvío dentro del minuto da 429 y no manda otro correo', async () => {
      const { svc, correo } = armar({ usuario: activa, reciente: true });
      const e = await svc.invitar(admin, 't1', 'u1').catch((x: unknown) => x);
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(429);
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
    });

    it('guarda el hash, vence en 3 días, cierra la invitación anterior y anota quién invitó a quién', async () => {
      const { tx, correo, bitacora, svc } = armar({ usuario: activa });
      const r = await svc.invitar(admin, 't1', 'u1');
      expect(r).toEqual({ enviado: true, registrada: false, motivo: null });
      const guardado = tx.tokenAcceso.create.mock.calls[0][0].data;
      const texto: string = correo.enviarTransaccional.mock.calls[0][2];
      const t = /bienvenida#token=([\w-]+)/.exec(texto)![1];
      expect(guardado.hashToken).toBe(hashToken(t));
      expect(guardado.tipo).toBe('INVITACION');
      expect(guardado.expiraEn.getTime() - Date.now()).toBeGreaterThan(71 * 3_600_000);
      expect(guardado.expiraEn.getTime() - Date.now()).toBeLessThanOrEqual(72 * 3_600_000);
      expect(tx.tokenAcceso.updateMany.mock.calls[0][0].where).toEqual({
        usuarioId: 'u1',
        tipo: 'INVITACION',
        usadoEn: null,
      });
      const anotado = bitacora.registrar.mock.calls[0][0];
      expect(anotado).toMatchObject({ accion: 'auth.invitacion-enviada', usuario: admin, tenantId: 't1' });
      expect(anotado.detalle).toMatchObject({ usuarioId: 'u1', rol: 'DOCENTE', modo: 'correo' });
      // el token en claro no llega a la bitácora
      expect(JSON.stringify(anotado)).not.toContain(t);
    });

    it('en modo bitácora (local) lo dice: queda registrada, no salió correo', async () => {
      const { svc, bitacora } = armar({ usuario: activa, correo: { ok: true, skipped: true } });
      const r = await svc.invitar(admin, 't1', 'u1');
      expect(r).toEqual({ enviado: false, registrada: true, motivo: 'modo bitácora' });
      expect(bitacora.registrar.mock.calls[0][0].detalle.modo).toBe('bitacora');
    });

    it('si el proveedor falla lo dice y lo deja anotado como fallo', async () => {
      const { svc, bitacora } = armar({
        usuario: activa,
        correo: { ok: false, error: 'Falta CORREO_REMITENTE' },
      });
      const r = await svc.invitar(admin, 't1', 'u1');
      expect(r).toEqual({ enviado: false, registrada: false, motivo: 'Falta CORREO_REMITENTE' });
      expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({ exito: false, codigo: 502 });
    });
  });

  describe('reenviar en lote', () => {
    const cuentas = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `p${i}`,
        email: `p${i}@colegio.mx`,
        nombre: `Persona ${i}`,
        rol: 'DOCENTE',
        tenantId: 't1',
        activo: true,
      }));

    it('exige confirmar: sin ello no sale ningún correo', async () => {
      const { svc, correo } = armar({ lote: cuentas(3) });
      await expect(svc.invitarVarios(admin, 't1', { ambito: 'personal' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: 'sí' as never }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
    });

    it('pide un ámbito válido', async () => {
      const { svc } = armar();
      await expect(svc.invitarVarios(admin, 't1', { confirmar: true })).rejects.toThrow(/personal/);
      await expect(svc.invitarVarios(admin, 't1', { ambito: 'todos', confirmar: true })).rejects.toThrow(/personal/);
    });

    it('solo busca activas, sin estrenar, del ámbito y nunca a quien lo pide', async () => {
      const { prisma, svc } = armar({ lote: cuentas(2) });
      await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      const donde = prisma.usuario.findMany.mock.calls[0][0].where;
      expect(donde).toMatchObject({ tenantId: 't1', activo: true, ultimoAcceso: null, id: { not: 'adm' } });
      expect(donde.rol.in).toContain('CAJA');
      expect(donde.rol.in).toContain('DOCENTE');
      // familias, alumnos y superadministradores no entran al «personal»
      for (const fuera of ['TUTOR', 'ALUMNO', 'SUPER_ADMIN']) expect(donde.rol.in).not.toContain(fuera);
    });

    it('«familias» busca solo cuentas de tutor y de alumno', async () => {
      const { prisma, svc } = armar({ lote: [] });
      await svc.invitarVarios(admin, 't1', { ambito: 'familias', confirmar: true });
      expect(prisma.usuario.findMany.mock.calls[0][0].where.rol.in.sort()).toEqual(['ALUMNO', 'TUTOR']);
    });

    it('acotar por ids sigue exigiendo los mismos criterios', async () => {
      const { prisma, svc } = armar({ lote: cuentas(1) });
      await svc.invitarVarios(admin, 't1', { ambito: 'personal', usuarioIds: ['p0', 'adm'], confirmar: true });
      const donde = prisma.usuario.findMany.mock.calls[0][0].where;
      expect(donde.id).toEqual({ not: 'adm', in: ['p0', 'adm'] });
      expect(donde.activo).toBe(true);
      expect(donde.ultimoAcceso).toBeNull();
    });

    it('manda una a cada una, cuenta lo que pasó y deja UNA sola entrada en la bitácora', async () => {
      const { svc, correo, bitacora } = armar({ lote: cuentas(7) });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      expect(r).toEqual({
        elegibles: 7,
        enviadas: 7,
        registradas: 0,
        omitidasRecientes: 0,
        fallidas: 0,
        restantes: 0,
      });
      expect(correo.enviarTransaccional).toHaveBeenCalledTimes(7);
      expect(bitacora.registrar).toHaveBeenCalledTimes(1);
      expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({
        accion: 'auth.invitacion-lote',
        usuario: admin,
        tenantId: 't1',
      });
      // ningún correo ni token en la entrada de lote
      const texto = JSON.stringify(bitacora.registrar.mock.calls[0][0].detalle);
      expect(texto).not.toContain('@colegio.mx');
      expect(texto).not.toContain('token=');
    });

    it('en modo bitácora cuenta las registradas aparte', async () => {
      const { svc } = armar({ lote: cuentas(3), correo: { ok: true, skipped: true } });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      expect(r).toMatchObject({ enviadas: 3, registradas: 3, fallidas: 0 });
    });

    it('no repite a quien ya recibió una invitación en la última hora: cada pasada avanza', async () => {
      const { svc, prisma } = armar({ lote: cuentas(2), elegibles: 2, yaInvitadas: 200 });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      const donde = prisma.usuario.findMany.mock.calls[0][0].where;
      expect(donde.tokensAcceso.none).toMatchObject({ tipo: 'INVITACION' });
      expect(donde.tokensAcceso.none.creadoEn.gt).toBeInstanceOf(Date);
      const hace = Date.now() - donde.tokensAcceso.none.creadoEn.gt.getTime();
      expect(hace).toBeGreaterThan(59 * 60_000);
      expect(hace).toBeLessThan(61 * 60_000);
      // la cuenta de las que ya recibieron una usa la misma ventana, con `some`
      const cuentaYa = prisma.usuario.count.mock.calls.find(([a]: [{ where: { tokensAcceso?: { some?: unknown } } }]) => a.where.tokensAcceso?.some)![0];
      expect(cuentaYa.where.tokensAcceso?.some).toMatchObject({ tipo: 'INVITACION' });
      expect(r).toMatchObject({ elegibles: 2, enviadas: 2, omitidasRecientes: 200, restantes: 0 });
    });

    it('con más cuentas que el tope manda una tanda y dice cuántas faltan', async () => {
      const { svc, prisma } = armar({ lote: cuentas(4), elegibles: 650 });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      expect(prisma.usuario.findMany.mock.calls[0][0].take).toBe(200);
      expect(r.elegibles).toBe(650);
      expect(r.restantes).toBe(646);
    });

    it('salta a quien ya recibió una hace menos de un minuto', async () => {
      const { svc, correo } = armar({ lote: cuentas(3), reciente: true });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      expect(r).toMatchObject({ enviadas: 0, omitidasRecientes: 3 });
      expect(correo.enviarTransaccional).not.toHaveBeenCalled();
    });

    it('una falla del proveedor no tumba el lote: se cuenta y el resto sigue', async () => {
      const { svc, correo } = armar({ lote: cuentas(3) });
      correo.enviarTransaccional
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: false, error: 'rechazado' })
        .mockResolvedValueOnce({ ok: true });
      const r = await svc.invitarVarios(admin, 't1', { ambito: 'personal', confirmar: true });
      expect(r).toMatchObject({ enviadas: 2, fallidas: 1 });
    });
  });
});
