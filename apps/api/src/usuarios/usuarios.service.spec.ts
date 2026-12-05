import { BadRequestException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { UsuarioActual } from '../auth/tipos';
import { UsuariosService } from './usuarios.service';

/**
 * Usuarios: alta de personal por invitación, cuentas de familia que no se
 * crean aquí y contraseñas que cierran los enlaces viejos.
 */

const admin = { id: 'adm', rol: 'ADMIN', email: 'adm@colegio.mx', tenantId: 't1' } as UsuarioActual;

function armar(opts: { existente?: unknown; destino?: Record<string, unknown> } = {}) {
  const tx = {
    usuario: { update: jest.fn().mockResolvedValue({}) },
    tokenAcceso: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
  };
  const prisma = {
    usuario: {
      findUnique: jest.fn().mockResolvedValue(opts.existente ?? null),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 'adm',
        passwordHash: bcrypt.hashSync('la-actual-123', 4),
        intentosFallidos: 0,
        bloqueadoHasta: null,
      }),
      findFirst: jest.fn().mockResolvedValue(opts.destino ?? null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(2),
      create: jest.fn(async ({ data }: { data: Record<string, unknown>; select?: Record<string, boolean> }) => ({
        id: 'nuevo',
        activo: true,
        ultimoAcceso: null,
        creadoEn: new Date(),
        ...data,
      })),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    tokenAcceso: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const acceso = {
    invitar: jest.fn().mockResolvedValue({ enviado: true, registrada: false, motivo: null }),
  };
  return { prisma, tx, acceso, svc: new UsuariosService(prisma as never, acceso as never) };
}

describe('alta de personal', () => {
  it('sin contraseña la cuenta nace con una clave que nadie conoce y sale la invitación', async () => {
    const { prisma, acceso, svc } = armar();
    const r = await svc.crear(admin, 't1', { email: 'Caja@Colegio.mx', nombre: 'Caja', rol: 'CAJA' } as never);
    const datos = prisma.usuario.create.mock.calls[0][0].data;
    expect(datos).toMatchObject({ email: 'caja@colegio.mx', rol: 'CAJA', tenantId: 't1' });
    // el hash existe (la columna es obligatoria) pero no corresponde a ninguna clave tecleable
    expect(datos.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare('', String(datos.passwordHash))).toBe(false);
    expect(acceso.invitar).toHaveBeenCalledWith(admin, 't1', 'nuevo');
    expect(r.invitacion).toEqual({ enviado: true, registrada: false, motivo: null });
    // el hash nunca se devuelve: el `select` de la creación no lo pide
    expect(prisma.usuario.create.mock.calls[0][0].select).not.toHaveProperty('passwordHash');
  });

  it('con contraseña no manda invitación: es el camino de entregarla en persona', async () => {
    const { prisma, acceso, svc } = armar();
    const r = await svc.crear(admin, 't1', {
      email: 'a@colegio.mx',
      nombre: 'A',
      rol: 'DOCENTE',
      password: 'una-contraseña-larga',
    } as never);
    expect(acceso.invitar).not.toHaveBeenCalled();
    expect(r.invitacion).toBeNull();
    expect(await bcrypt.compare('una-contraseña-larga', String(prisma.usuario.create.mock.calls[0][0].data.passwordHash))).toBe(true);
  });

  it('si la invitación falla la cuenta existe y lo dice, sin tumbar el alta', async () => {
    const { acceso, svc } = armar();
    acceso.invitar.mockRejectedValue(new Error('Falta CORREO_REMITENTE'));
    const r = await svc.crear(admin, 't1', { email: 'a@colegio.mx', nombre: 'A', rol: 'RECEPCION' } as never);
    expect(r.invitacion).toEqual({ enviado: false, registrada: false, motivo: 'Falta CORREO_REMITENTE' });
  });

  it.each([
    'ADMIN',
    'DIRECTOR',
    'DOCENTE',
    'OPERADOR',
    'RECEPCION',
    'PREFECTO',
    'ORIENTADOR',
    'CONTROL_ESCOLAR',
    'CAJA',
    'RECTOR',
    'DIRECTOR_ACADEMICO',
  ])('crea una cuenta de %s', async (rol) => {
    const { prisma, svc } = armar();
    await svc.crear(admin, 't1', { email: 'x@colegio.mx', nombre: 'X', rol } as never);
    expect(prisma.usuario.create.mock.calls[0][0].data.rol).toBe(rol);
  });

  it('no crea una cuenta TUTOR: quedaría huérfana, sin expediente ni hijos', async () => {
    const { prisma, svc } = armar();
    await expect(
      svc.crear(admin, 't1', { email: 'x@colegio.mx', nombre: 'X', rol: 'TUTOR' } as never),
    ).rejects.toThrow(/Familias/);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('un superadministrador solo se crea con contraseña y solo lo crea otro superadministrador', async () => {
    const { svc } = armar();
    await expect(
      svc.crear(admin, 't1', { email: 'x@colegio.mx', nombre: 'X', rol: 'SUPER_ADMIN', password: 'larga-larga-1' } as never),
    ).rejects.toThrow(/SUPER_ADMIN/);
    const sup = { ...admin, rol: 'SUPER_ADMIN' } as UsuarioActual;
    await expect(
      svc.crear(sup, 't1', { email: 'x@colegio.mx', nombre: 'X', rol: 'SUPER_ADMIN' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un correo repetido es 409 y no se invita a nadie', async () => {
    const { acceso, svc } = armar({ existente: { id: 'otro' } });
    await expect(
      svc.crear(admin, 't1', { email: 'x@colegio.mx', nombre: 'X', rol: 'CAJA' } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(acceso.invitar).not.toHaveBeenCalled();
  });

  it('pasar a alguien a TUTOR, o sacar a un tutor de su rol, también se rechaza', async () => {
    const aTutor = armar({ destino: { id: 'u1', tenantId: 't1', rol: 'CAJA', activo: true, tutorId: null } });
    await expect(aTutor.svc.actualizar(admin, 't1', 'u1', { rol: 'TUTOR' } as never)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const deTutor = armar({ destino: { id: 'u2', tenantId: 't1', rol: 'TUTOR', activo: true, tutorId: 'tut' } });
    await expect(deTutor.svc.actualizar(admin, 't1', 'u2', { rol: 'CAJA' } as never)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('listar', () => {
  it('cada cuenta trae cuándo se le invitó y si el enlace sigue vivo', async () => {
    const { prisma, svc } = armar();
    const base = { activo: true, ultimoAcceso: null, creadoEn: new Date(), rol: 'DOCENTE', tenantId: 't1', nombre: 'N' };
    prisma.usuario.findMany.mockResolvedValue([
      { ...base, id: 'a', email: 'a@x.mx' },
      { ...base, id: 'b', email: 'b@x.mx' },
      { ...base, id: 'c', email: 'c@x.mx' },
    ]);
    const cuando = new Date('2026-12-05T10:00:00Z');
    prisma.tokenAcceso.groupBy.mockResolvedValue([
      { usuarioId: 'a', _max: { creadoEn: cuando } },
      { usuarioId: 'b', _max: { creadoEn: cuando } },
    ]);
    prisma.tokenAcceso.findMany.mockResolvedValue([{ usuarioId: 'a' }]);
    const r = await svc.listar('t1');
    expect(r.map((c) => [c.id, c.invitadoEn, c.invitacionVigente])).toEqual([
      ['a', cuando, true],
      ['b', cuando, false],
      ['c', null, false],
    ]);
    // todo acotado al plantel
    expect(prisma.tokenAcceso.groupBy.mock.calls[0][0].where).toMatchObject({ tipo: 'INVITACION', usuario: { tenantId: 't1' } });
    expect(prisma.tokenAcceso.findMany.mock.calls[0][0].where).toMatchObject({ usadoEn: null, usuario: { tenantId: 't1' } });
  });
});

describe('cambiar la contraseña cierra los enlaces viejos', () => {
  it('el reset de administración cierra sesiones y enlaces pendientes en la misma transacción', async () => {
    const { tx, svc } = armar({ destino: { id: 'u1', tenantId: 't1', rol: 'DOCENTE' } });
    await svc.restablecerPassword(admin, 't1', 'u1', 'otra-contraseña-larga');
    expect(tx.usuario.update.mock.calls[0][0].data.sesionesValidasDesde).toBeInstanceOf(Date);
    expect(tx.tokenAcceso.updateMany.mock.calls[0][0]).toEqual({
      where: { usuarioId: 'u1', usadoEn: null },
      data: { usadoEn: expect.any(Date) },
    });
  });

  it('el cambio propio también: ningún enlace viejo vuelve a cambiarla ni sigue abierta otra sesión', async () => {
    const { tx, svc } = armar();
    await svc.cambiarPasswordPropia(admin, 'la-actual-123', 'una-nueva-larga-9');
    expect(tx.usuario.update.mock.calls[0][0].data.sesionesValidasDesde).toBeInstanceOf(Date);
    expect(tx.tokenAcceso.updateMany.mock.calls[0][0].where).toEqual({ usuarioId: 'adm', usadoEn: null });
  });

  it('si la actual no coincide no se toca nada', async () => {
    const { tx, svc } = armar();
    await expect(svc.cambiarPasswordPropia(admin, 'no-es-esta-123', 'una-nueva-larga-9')).rejects.toThrow(/actual/);
    expect(tx.usuario.update).not.toHaveBeenCalled();
    expect(tx.tokenAcceso.updateMany).not.toHaveBeenCalled();
  });
});
