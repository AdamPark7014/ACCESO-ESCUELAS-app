import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { ConsolaService } from './consola.service';

/** CONSOLA — el operador de la plataforma maneja todas las escuelas desde un solo sitio. */

const operador = { id: 'u-sa', rol: 'SUPER_ADMIN', email: 'z@x.mx', tenantId: null } as UsuarioActual;
const director = { id: 'u-d', rol: 'DIRECTOR', email: 'd@x.mx', tenantId: 't1' } as UsuarioActual;
const rector = { id: 'u-r', rol: 'RECTOR', email: 'r@x.mx', tenantId: 't1' } as UsuarioActual;

const alta = {
  nombre: 'Colegio Xicoténcatl',
  slug: 'xicotencatl',
  montoAnualCentavos: 30_000,
  comisionBps: 120,
  ciclo: { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-09' },
  admin: { nombre: 'Laura Méndez', email: 'Laura@Colegio.mx' },
};

function armar() {
  const tx: any = {
    tenant: { create: jest.fn().mockResolvedValue({ id: 't-n' }), update: jest.fn() },
    cicloEscolar: { create: jest.fn() },
    configCobroColegio: { create: jest.fn(), upsert: jest.fn() },
    usuario: { create: jest.fn().mockResolvedValue({ id: 'u-n' }) },
  };
  const prisma: any = {
    tenant: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    usuario: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  const acceso = { invitar: jest.fn().mockResolvedValue({ enviado: true, motivo: null }) };
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  return {
    prisma,
    tx,
    acceso,
    svc: new ConsolaService(prisma, acceso as never, bitacora as never),
  };
}

describe('ConsolaService', () => {
  it('nadie más que el operador de la plataforma entra (ni dirección ni rectoría)', async () => {
    const { svc } = armar();
    await expect(svc.escuelas(director)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.alta(rector, alta)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('da de alta la escuela completa en una transacción e invita a su administrador', async () => {
    const { tx, acceso, svc } = armar();
    const r = await svc.alta(operador, alta);
    expect(tx.tenant.create.mock.calls[0][0].data).toMatchObject({
      nombre: 'Colegio Xicoténcatl',
      slug: 'xicotencatl',
      montoAnualCentavos: 30_000,
    });
    expect(tx.cicloEscolar.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't-n',
      vigente: true,
    });
    expect(tx.configCobroColegio.create.mock.calls[0][0].data).toEqual({
      tenantId: 't-n',
      comisionBps: 120,
    });
    const admin = tx.usuario.create.mock.calls[0][0].data;
    expect(admin).toMatchObject({ rol: 'ADMIN', email: 'laura@colegio.mx', tenantId: 't-n' });
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(acceso.invitar).toHaveBeenCalledWith(operador, 't-n', 'u-n');
    expect(r).toMatchObject({ tenantId: 't-n', invitacion: { enviado: true } });
  });

  it('no repite clave de escuela ni correo de administrador', async () => {
    const { prisma, svc } = armar();
    prisma.tenant.findUnique.mockResolvedValueOnce({ id: 't-x' });
    await expect(svc.alta(operador, alta)).rejects.toBeInstanceOf(ConflictException);
    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 'u-x' });
    await expect(svc.alta(operador, alta)).rejects.toBeInstanceOf(ConflictException);
  });

  it('valida clave, comisión y fechas', async () => {
    const { svc } = armar();
    await expect(svc.alta(operador, { ...alta, slug: 'Con Espacios' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.alta(operador, { ...alta, comisionBps: 5000 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      svc.alta(operador, {
        ...alta,
        ciclo: { nombre: '2026-2027', inicia: '2027-01-01', termina: '2026-01-01' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('edita cuota, comisión y estado de una escuela', async () => {
    const { prisma, tx, svc } = armar();
    prisma.tenant.findUnique.mockResolvedValue({ id: 't1' });
    jest.spyOn(svc, 'escuela').mockResolvedValue({ id: 't1' } as never);
    await svc.editar(operador, 't1', { montoAnualCentavos: 25_000, comisionBps: 80, activo: false });
    expect(tx.tenant.update.mock.calls[0][0].data).toEqual({
      montoAnualCentavos: 25_000,
      activo: false,
    });
    expect(tx.configCobroColegio.upsert.mock.calls[0][0].update).toEqual({ comisionBps: 80 });
  });

  it('un campo vacío no se guarda como comisión 0 % o cuota $0', async () => {
    const { prisma, svc } = armar();
    prisma.tenant.findUnique.mockResolvedValue({ id: 't1', activo: true, configCobro: null });
    await expect(svc.editar(operador, 't1', { comisionBps: '' as never })).rejects.toThrow(
      '0 % a 10 %',
    );
    await expect(svc.editar(operador, 't1', { activo: 'false' as never })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('dos altas a la vez con la misma clave dan 409, no 500', async () => {
    const { prisma, svc } = armar();
    prisma.$transaction.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    await expect(svc.alta(operador, alta)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('ConsolaService en producción', () => {
  const entorno = process.env.NODE_ENV;
  beforeEach(() => {
    process.env.NODE_ENV = 'production';
  });
  afterEach(() => {
    process.env.NODE_ENV = entorno;
  });

  it('el operador sin 2FA no entra por la web', async () => {
    const { prisma, svc } = armar();
    prisma.usuario.findUnique.mockResolvedValue({ totpActivo: false });
    await expect(svc.escuelas(operador)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un comando firmado por la consola central sí entra: la firma es el segundo factor', async () => {
    // Sin 2FA en la cuenta (findUnique da null): no se consulta el TOTP.
    const { svc } = armar();
    await expect(svc.alta({ ...operador, firmadoPorConsola: true }, alta)).resolves.toBeDefined();
  });

  it('la firma no le abre la consola a quien no es SUPER_ADMIN', async () => {
    const { svc } = armar();
    await expect(svc.alta({ ...director, firmadoPorConsola: true }, alta)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
