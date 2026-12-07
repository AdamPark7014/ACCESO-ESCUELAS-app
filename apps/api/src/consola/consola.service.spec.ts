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
    cicloEscolar: { create: jest.fn().mockResolvedValue({ id: 'c-n', inicia: new Date('2026-08-24T12:00:00Z') }) },
    planCobro: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    nivelDeEscuela: { createMany: jest.fn() },
    grupoEscolar: { createMany: jest.fn() },
    materia: { createMany: jest.fn() },
    configCobroColegio: { create: jest.fn(), upsert: jest.fn() },
    usuario: {
      create: jest
        .fn()
        .mockImplementation(async ({ data }: { data: { rol: string } }) => ({
          id: data.rol === 'CONTROL_ESCOLAR' ? 'u-ce' : 'u-n',
        })),
    },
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

describe('ConsolaService · alta con plantilla (alta sin código, 07-12-2026)', () => {
  const primaria = {
    ...alta,
    plantilla: 'PREESCOLAR_PRIMARIA',
    niveles: [
      { nivel: 'PREESCOLAR', grados: 3, gruposPorGrado: 2, cupo: 25 },
      { nivel: 'PRIMARIA', grados: 6, gruposPorGrado: 2, cupo: 35 },
    ],
    alumnosContratados: 400,
    cct: ' 21ppr0123x ',
    controlEscolar: { nombre: 'Ana Ruiz', email: 'Control@Colegio.mx' },
  };

  it('el alta sin plantilla sigue igual: no crea niveles, grupos, materias ni otra cuenta', async () => {
    const { tx, acceso, svc } = armar();
    const r = await svc.alta(operador, alta);
    expect(tx.nivelDeEscuela.createMany).not.toHaveBeenCalled();
    expect(tx.grupoEscolar.createMany).not.toHaveBeenCalled();
    expect(tx.materia.createMany).not.toHaveBeenCalled();
    expect(tx.usuario.create).toHaveBeenCalledTimes(1);
    expect(acceso.invitar).toHaveBeenCalledTimes(1);
    expect(r).not.toHaveProperty('controlEscolar');
    expect(tx.tenant.create.mock.calls[0][0].data).toMatchObject({
      tipoInstitucion: null,
      cct: null,
      alumnosContratados: null,
    });
  });

  it('crea niveles, 18 grupos del ciclo vigente, materias SEP y la cuenta de control escolar invitada', async () => {
    const { tx, acceso, svc } = armar();
    const r = await svc.alta(operador, primaria);
    expect(tx.tenant.create.mock.calls[0][0].data).toMatchObject({
      tipoInstitucion: 'PREESCOLAR_PRIMARIA',
      cct: '21PPR0123X',
      alumnosContratados: 400,
    });
    const niveles = tx.nivelDeEscuela.createMany.mock.calls[0][0].data;
    expect(niveles).toEqual([
      expect.objectContaining({ tenantId: 't-n', nivel: 'PREESCOLAR', organizacion: 'GRUPO_FIJO', grados: 3 }),
      expect.objectContaining({ nivel: 'PRIMARIA', periodicidad: 'ANUAL', grados: 6, turno: 'Matutino' }),
    ]);
    const grupos = tx.grupoEscolar.createMany.mock.calls[0][0].data;
    expect(grupos).toHaveLength(18);
    expect(grupos[0]).toEqual({
      tenantId: 't-n',
      cicloId: 'c-n',
      nombre: 'Kínder 1 A',
      nivel: 'PREESCOLAR',
      grado: 1,
      letra: 'A',
      cupo: 25,
    });
    const materias = tx.materia.createMany.mock.calls[0][0].data;
    expect(materias).toHaveLength(8);
    expect(materias).toContainEqual({ tenantId: 't-n', nombre: 'Lenguajes (Primaria)', nivel: 'PRIMARIA' });
    const ce = tx.usuario.create.mock.calls[1][0].data;
    expect(ce).toMatchObject({ rol: 'CONTROL_ESCOLAR', email: 'control@colegio.mx', tenantId: 't-n' });
    expect(ce.passwordHash).toMatch(/^\$2[aby]\$/);
    // Bloque 4: un plan de cobro base por nivel, sin montos, que cobra desde septiembre.
    const planes = tx.planCobro.createMany.mock.calls[0][0].data;
    expect(planes.map((p: { nivel: string }) => p.nivel)).toEqual(['PREESCOLAR', 'PRIMARIA']);
    expect(planes[0]).toMatchObject({ tenantId: 't-n', cicloId: 'c-n', inscripcionCentavos: 0, colegiaturaCentavos: 0, colegiaturas: 10, mesInicio: 9 });
    expect(acceso.invitar).toHaveBeenCalledWith(operador, 't-n', 'u-ce');
    expect(r).toMatchObject({
      plantilla: 'PREESCOLAR_PRIMARIA',
      creado: { niveles: 2, grupos: 18, materias: 8, cuentas: 2 },
      controlEscolar: { usuarioId: 'u-ce', invitacion: { enviado: true } },
    });
  });

  it('universidad: solo el nivel en oferta libre, sin grupos ni materias', async () => {
    const { tx, svc } = armar();
    await svc.alta(operador, { ...alta, plantilla: 'UNIVERSIDAD' });
    expect(tx.nivelDeEscuela.createMany.mock.calls[0][0].data[0]).toMatchObject({
      nivel: 'UNIVERSIDAD',
      organizacion: 'OFERTA_LIBRE',
      periodicidad: 'SEMESTRAL',
    });
    expect(tx.grupoEscolar.createMany).not.toHaveBeenCalled();
    expect(tx.materia.createMany).not.toHaveBeenCalled();
  });

  it('valida grados, letras, cupo, alumnos contratados, CCT y la cuenta de control escolar', async () => {
    const { tx, svc } = armar();
    const casos: Array<[Record<string, unknown>, RegExp]> = [
      [{ niveles: [{ nivel: 'PRIMARIA', grados: 9 }] }, /de 1 a 6/],
      [{ niveles: [{ nivel: 'PRIMARIA', gruposPorGrado: 27 }] }, /de la A a la Z/],
      [{ niveles: [{ nivel: 'PRIMARIA', cupo: 300 }] }, /cupo/],
      [{ plantilla: 'SECUNDARIA', niveles: [{ nivel: 'PRIMARIA' }] }, /no lleva primaria/],
      [{ plantilla: 'GUARDERIA' }, /tipo de institución/],
      [{ alumnosContratados: 0 }, /alumnos contratados/],
      [{ alumnosContratados: '' }, /alumnos contratados/],
      [{ cct: '!!' }, /CCT/],
      [{ controlEscolar: { nombre: 'Ana', email: 'sin-arroba' } }, /control escolar/],
      [{ controlEscolar: { nombre: 'Ana Ruiz', email: 'laura@colegio.mx' } }, /distinto/],
    ];
    for (const [extra, mensaje] of casos) {
      await expect(svc.alta(operador, { ...primaria, ...extra } as never)).rejects.toThrow(mensaje);
    }
    expect(tx.tenant.create).not.toHaveBeenCalled();
  });

  it('no repite el correo de control escolar', async () => {
    const { prisma, svc } = armar();
    prisma.usuario.findUnique.mockImplementation(async ({ where }: { where: { email: string } }) =>
      where.email === 'control@colegio.mx' ? { id: 'u-x' } : null,
    );
    await expect(svc.alta(operador, primaria)).rejects.toThrow(/control escolar ya tiene cuenta/);
  });

  it('la vista previa cuenta lo que se crearía sin escribir nada', async () => {
    const { prisma, tx, svc } = armar();
    const v = await svc.vistaPrevia(operador, primaria);
    expect(v.conteos).toEqual({ niveles: 2, grupos: 18, materias: 8, cuentas: 2 });
    expect(v.niveles[1]!.grupos).toHaveLength(12);
    expect(v.niveles[1]!.grupos.at(-1)).toBe('6o Primaria B');
    expect(v.cct).toBe('21PPR0123X');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.tenant.create).not.toHaveBeenCalled();
    // Sin plantilla: solo la cuenta del administrador.
    const vacia = await svc.vistaPrevia(operador, {});
    expect(vacia.conteos).toEqual({ niveles: 0, grupos: 0, materias: 0, cuentas: 1 });
    await expect(svc.vistaPrevia(director, primaria)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      svc.vistaPrevia(operador, { plantilla: 'SECUNDARIA', niveles: [{ nivel: 'PRIMARIA' }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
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
