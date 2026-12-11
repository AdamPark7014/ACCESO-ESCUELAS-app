import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';
import { EstructuraService } from './estructura.service';

/**
 * Ciclos y grupos (B-3): lo primero que un colegio nuevo hace solo. Se prueba la regla, no el ORM: un ciclo vigente,
 * sin traslape, ciclo cerrado = cerrado; el grupo con su nombre generado, el cupo que no baja de los alumnos, archivar
 * solo lo vacío y la dirección acotada a su nivel o carrera (con el 403 que dice qué hacer cuando no tiene ninguno).
 */

const ADMIN = { id: 'adm', email: 'a@x.mx', rol: 'ADMIN', tenantId: 't1' } as UsuarioActual;
const RECTOR = { id: 'rec', email: 'r@x.mx', rol: 'DIRECTOR', rolReal: 'RECTOR', tenantId: 't1' } as UsuarioActual;
const DIRECTOR = { id: 'dir', email: 'd@x.mx', rol: 'DIRECTOR', tenantId: 't1' } as UsuarioActual;

const NIVEL_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];
const CARRERA_ISC = [{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }];

const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

// «Hoy» fijo: las reglas de «ya terminó» no pueden depender del día en que corra la prueba.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-12-05T12:00:00.000Z'),
    doNotFake: [
      'nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
      'queueMicrotask', 'performance', 'hrtime',
    ],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const CICLO_2526 = {
  id: 'c-2526',
  tenantId: 't1',
  nombre: '2025-2026',
  inicia: dia('2025-08-25'),
  termina: dia('2026-07-15'),
  vigente: true,
  cerradoEn: null,
  calendario: 'ESCOLAR_SEP',
};
const CICLO_2627 = {
  id: 'c-2627',
  tenantId: 't1',
  nombre: '2026-2027',
  inicia: dia('2026-08-24'),
  termina: dia('2027-07-16'),
  vigente: false,
  cerradoEn: null,
  calendario: 'ESCOLAR_SEP',
};

/** El ciclo de universidad del mismo año: los grupos de universidad viven aquí (un ciclo por calendario). */
const CICLO_SUP = { ...CICLO_2627, id: 's-2627', nombre: '2026-2027 · Universidad', calendario: 'SUPERIOR' };

function grupo(extra: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    tenantId: 't1',
    cicloId: 'c-2627',
    nombre: '1o Primaria A',
    nivel: 'PRIMARIA',
    grado: 1,
    letra: 'A',
    cupo: 30,
    programaId: null,
    archivadoEn: null,
    ciclo: { nombre: '2026-2027', cerradoEn: null, calendario: 'ESCOLAR_SEP' },
    programa: null,
    _count: { cursos: 0, alumnos: 0 },
    ...extra,
  };
}

function armar(
  opts: {
    ciclos?: Array<Record<string, unknown>>;
    ciclo?: Record<string, unknown> | null;
    grupo?: Record<string, unknown> | null;
    igual?: Record<string, unknown> | null;
    programa?: Record<string, unknown> | null;
    alcance?: unknown[];
  } = {},
) {
  const base = {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(opts.alcance ?? []) },
    cicloEscolar: {
      findMany: jest.fn().mockResolvedValue(opts.ciclos ?? []),
      findFirst: jest.fn().mockResolvedValue(opts.ciclo === undefined ? CICLO_2627 : opts.ciclo),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'nuevo', cerradoEn: null, ...data })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...CICLO_2627, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    grupoEscolar: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest
        .fn()
        // `grupoDe` pide con include; `exigirNombreLibre` con select de archivadoEn.
        .mockImplementation((args: { include?: unknown }) =>
          Promise.resolve(args?.include ? (opts.grupo === undefined ? grupo() : opts.grupo) : (opts.igual ?? null)),
        ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'g-nuevo', ...data })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...grupo(), ...data })),
    },
    nivelDeEscuela: { findMany: jest.fn().mockResolvedValue([]) },
    programaAcademico: {
      findFirst: jest.fn().mockResolvedValue(opts.programa === undefined ? { id: 'prog-isc', nombre: 'Ingeniería en Sistemas' } : opts.programa),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $executeRaw: jest.fn().mockResolvedValue(0),
    $transaction: jest.fn(),
  };
  // El candado de plantel solo vale tomado con el cliente de LA transacción (`base`). El cliente de fuera lo revienta: un
  // `this.prisma.$executeRaw` lo tomaría en otra conexión y lo soltaría al instante, y las pruebas de abajo se pondrían rojas.
  const candado = base.$executeRaw;
  // Las transacciones con candado reciben el cliente de la transacción (`base`). Mientras corre, tocar los ciclos por el
  // cliente de fuera (`this.prisma`) revienta: una lectura o escritura que se sale de la transacción rompería el candado
  // y estas pruebas tienen que ponerse rojas.
  let dentro = false;
  const prisma = {
    ...base,
    $executeRaw: jest.fn(() => {
      throw new Error('El candado se tomó con this.prisma: debe ser tx, dentro de la transacción.');
    }),
    get cicloEscolar() {
      if (dentro) throw new Error('Los ciclos se tocaron con this.prisma DENTRO de la transacción: debe ser tx.');
      return base.cicloEscolar;
    },
  };
  prisma.$transaction.mockImplementation(async (arg: unknown) => {
    if (typeof arg !== 'function') return Promise.all(arg as Array<Promise<unknown>>);
    dentro = true;
    try {
      return await (arg as (tx: unknown) => Promise<unknown>)(base);
    } finally {
      dentro = false;
    }
  });
  return { prisma, candado, svc: new EstructuraService(prisma as never) };
}

async function error(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
}

describe('crear un ciclo', () => {
  it('el primero del colegio nace vigente y las fechas se guardan en UTC', async () => {
    const { prisma, svc } = armar({ ciclos: [] });
    await svc.crearCiclo('t1', { nombre: ' 2026-2027 ', inicia: '2026-08-24', termina: '2027-07-16' }, ADMIN);
    const datos = prisma.cicloEscolar.create.mock.calls[0][0].data;
    expect(datos).toMatchObject({ tenantId: 't1', nombre: '2026-2027', vigente: true });
    expect((datos.inicia as Date).toISOString()).toBe('2026-08-24T00:00:00.000Z');
  });

  it('uno que ya terminó no nace vigente aunque el colegio no tenga ninguno: tampoco se podría activar después', async () => {
    const { prisma, svc } = armar({ ciclos: [] });
    await svc.crearCiclo('t1', { nombre: '2024-2025', inicia: '2024-08-26', termina: '2025-07-11' }, ADMIN);
    expect(prisma.cicloEscolar.create.mock.calls[0][0].data.vigente).toBe(false);
  });

  it('uno que termina HOY todavía es el vigente del colegio vacío; el que terminó ayer no', async () => {
    const hoy = armar({ ciclos: [] });
    await hoy.svc.crearCiclo('t1', { nombre: '2025-2026', inicia: '2026-01-05', termina: '2026-12-05' }, ADMIN);
    expect(hoy.prisma.cicloEscolar.create.mock.calls[0][0].data.vigente).toBe(true);
    const ayer = armar({ ciclos: [] });
    await ayer.svc.crearCiclo('t1', { nombre: '2025-2026', inicia: '2026-01-05', termina: '2026-12-04' }, ADMIN);
    expect(ayer.prisma.cicloEscolar.create.mock.calls[0][0].data.vigente).toBe(false);
  });

  it('si ya hay uno vigente, el nuevo espera a que alguien lo active', async () => {
    const { prisma, svc } = armar({ ciclos: [CICLO_2526] });
    await svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, ADMIN);
    expect(prisma.cicloEscolar.create.mock.calls[0][0].data.vigente).toBe(false);
  });

  it('rechaza fechas al revés, y no guarda nada', async () => {
    const { prisma, svc } = armar();
    const e = await error(svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2027-07-16', termina: '2026-08-24' }, ADMIN));
    expect(e).toBeInstanceOf(BadRequestException);
    expect(prisma.cicloEscolar.create).not.toHaveBeenCalled();
  });

  it('rechaza un ciclo que se encima con otro, diciendo con cuál', async () => {
    const { prisma, svc } = armar({ ciclos: [CICLO_2526] });
    const e = await error(svc.crearCiclo('t1', { nombre: 'Intensivo', inicia: '2026-06-01', termina: '2026-09-30' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    expect((e as Error).message).toContain('2025-2026');
    expect(prisma.cicloEscolar.create).not.toHaveBeenCalled();
  });

  it('rechaza un nombre repetido aunque cambie la capitalización', async () => {
    const { svc } = armar({ ciclos: [{ ...CICLO_2526, nombre: 'Ciclo A' }] });
    const e = await error(svc.crearCiclo('t1', { nombre: 'ciclo a', inicia: '2030-08-01', termina: '2031-07-01' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
  });

  it('una dirección con nivel NO abre ciclos: cambia todo el colegio', async () => {
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA });
    const e = await error(svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, DIRECTOR));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(prisma.cicloEscolar.create).not.toHaveBeenCalled();
  });

  it('rectoría (dirección sobre todo el plantel) sí', async () => {
    const { prisma, svc } = armar();
    await svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, RECTOR);
    expect(prisma.cicloEscolar.create).toHaveBeenCalled();
    // el alcance no se consulta: rectoría no se recorta
    expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });

  it('la dirección académica ve el plantel entero pero no abre ciclos (el encargo nombra a administración, rectoría y control escolar)', async () => {
    const ACADEMICA = { ...RECTOR, rolReal: 'DIRECTOR_ACADEMICO' } as UsuarioActual;
    const { prisma, svc } = armar();
    const e = await error(
      svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, ACADEMICA),
    );
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.activarCiclo('t1', 'c-2627', ACADEMICA))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.cerrarCiclo('t1', 'c-2627', ACADEMICA))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.editarCiclo('t1', 'c-2627', { nombre: 'Otro' }, ACADEMICA))).toBeInstanceOf(ForbiddenException);
    expect(prisma.cicloEscolar.create).not.toHaveBeenCalled();
    expect((await svc.resumen('t1', ACADEMICA)).puedeGestionarCiclos).toBe(false);
    // los grupos sí: con el plantel entero a la vista
    await svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ACADEMICA);
    expect(prisma.grupoEscolar.create).toHaveBeenCalled();
  });

  it('crear toma el candado del plantel y lee y escribe dentro de la misma transacción', async () => {
    const { prisma, candado, svc } = armar({ ciclos: [] });
    await svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, ADMIN);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(candado).toHaveBeenCalledTimes(1);
    // el candado es del plantel: la cadena lleva su tenantId
    expect(JSON.stringify(candado.mock.calls[0])).toContain('ciclos:t1');
    expect(candado.mock.invocationCallOrder[0]).toBeLessThan(prisma.cicloEscolar.create.mock.invocationCallOrder[0]);
  });

  it('una dirección sin nivel ni carrera falla cerrado con el 403 que dice qué hacer', async () => {
    const { svc } = armar({ alcance: [] });
    const e = (await error(
      svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, DIRECTOR),
    )) as ForbiddenException;
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(e.message).toBe(MENSAJE_DIRECCION_SIN_ALCANCE);
  });
});

describe('editar, activar y cerrar un ciclo', () => {
  it('un ciclo cerrado ya no se edita', async () => {
    const { prisma, svc } = armar({ ciclo: { ...CICLO_2526, vigente: false, cerradoEn: new Date() } });
    const e = await error(svc.editarCiclo('t1', 'c-2526', { nombre: 'Otro' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('mover el fin de un ciclo al pasado se rechaza (para darlo por terminado está Cerrar); renombrarlo no', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2627, ciclos: [] });
    const e = await error(svc.editarCiclo('t1', 'c-2627', { termina: '2026-12-04' }, ADMIN));
    expect(e).toBeInstanceOf(BadRequestException);
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
    // un ciclo viejo que ya terminó y que no se toca en fechas: renombrar sigue valiendo
    const viejo = armar({ ciclo: { ...CICLO_2526, termina: dia('2026-07-10'), vigente: false }, ciclos: [] });
    await viejo.svc.editarCiclo('t1', 'c-2526', { nombre: '2025-2026 (anterior)' }, ADMIN);
    expect(viejo.prisma.cicloEscolar.update).toHaveBeenCalled();
  });

  it('editar se compara con los OTROS ciclos, no consigo mismo', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2627, ciclos: [CICLO_2526] });
    await svc.editarCiclo('t1', 'c-2627', { termina: '2027-07-20' }, ADMIN);
    expect(prisma.cicloEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', id: { not: 'c-2627' } });
    expect((prisma.cicloEscolar.update.mock.calls[0][0].data.termina as Date).toISOString()).toBe('2027-07-20T00:00:00.000Z');
  });

  it('renombrar un ciclo cuyas fechas ya se encimaban desde antes no choca: solo se revisa lo que cambió', async () => {
    const viejo = { ...CICLO_2627, id: 'c-viejo', inicia: dia('2026-09-01'), termina: dia('2027-06-30') };
    const { prisma, svc } = armar({ ciclo: viejo, ciclos: [CICLO_2627, CICLO_2526] });
    await svc.editarCiclo('t1', 'c-viejo', { nombre: 'Intensivo 2026' }, ADMIN);
    expect(prisma.cicloEscolar.update).toHaveBeenCalled();
    // pero si mueve las fechas, sí se revisa contra los demás
    const mueve = armar({ ciclo: viejo, ciclos: [CICLO_2627] });
    expect(await error(mueve.svc.editarCiclo('t1', 'c-viejo', { termina: '2027-06-29' }, ADMIN))).toBeInstanceOf(
      ConflictException,
    );
  });

  it('editar hacia las fechas de otro ciclo es 409', async () => {
    const { svc } = armar({ ciclo: CICLO_2627, ciclos: [CICLO_2526] });
    const e = await error(svc.editarCiclo('t1', 'c-2627', { inicia: '2026-06-01' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
  });

  it('un ciclo de otro plantel es 404', async () => {
    const { prisma, svc } = armar({ ciclo: null });
    expect(await error(svc.editarCiclo('t1', 'ajeno', { nombre: 'X' }, ADMIN))).toBeInstanceOf(NotFoundException);
    expect(await error(svc.activarCiclo('t1', 'ajeno', ADMIN))).toBeInstanceOf(NotFoundException);
    expect(await error(svc.cerrarCiclo('t1', 'ajeno', ADMIN))).toBeInstanceOf(NotFoundException);
    // el 404 sale de buscar con el plantel de quien pide, no de que el mock devuelva null
    for (const [args] of prisma.cicloEscolar.findFirst.mock.calls) {
      expect(args.where).toEqual({ id: 'ajeno', tenantId: 't1' });
    }
    expect(prisma.cicloEscolar.findFirst).toHaveBeenCalledTimes(3);
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('activar uno cierra el vigente anterior en la misma transacción y dice cuál', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2627 });
    prisma.cicloEscolar.findMany.mockResolvedValue([{ id: 'c-2526', nombre: '2025-2026' }]);
    const r = await svc.activarCiclo('t1', 'c-2627', ADMIN);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.cicloEscolar.updateMany.mock.calls[0][0]).toMatchObject({
      where: { tenantId: 't1', vigente: true, id: { not: 'c-2627' } },
      data: { vigente: false, cerradoEn: expect.any(Date) },
    });
    expect(prisma.cicloEscolar.update.mock.calls[0][0]).toEqual({ where: { id: 'c-2627' }, data: { vigente: true } });
    expect(r.cerrados).toEqual(['2025-2026']);
  });

  it('activar toma el candado del plantel antes de leer y cerrar', async () => {
    const { prisma, candado, svc } = armar({ ciclo: CICLO_2627 });
    prisma.cicloEscolar.findMany.mockResolvedValue([]);
    await svc.activarCiclo('t1', 'c-2627', ADMIN);
    expect(candado).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(candado.mock.calls[0])).toContain('ciclos:t1');
    expect(candado.mock.invocationCallOrder[0]).toBeLessThan(prisma.cicloEscolar.updateMany.mock.invocationCallOrder[0]);
  });

  it('un ciclo que ya terminó sin haber sido vigente no se activa: cerraría el actual para siempre', async () => {
    const pasado = { ...CICLO_2526, vigente: false, cerradoEn: null };
    const { prisma, svc } = armar({ ciclo: pasado });
    const e = (await error(svc.activarCiclo('t1', 'c-2526', ADMIN))) as Error;
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.message).toContain('terminó');
    expect(prisma.cicloEscolar.updateMany).not.toHaveBeenCalled();
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('un ciclo que termina hoy todavía se puede activar', async () => {
    const { prisma, svc } = armar({ ciclo: { ...CICLO_2627, termina: dia('2026-12-05') } });
    prisma.cicloEscolar.findMany.mockResolvedValue([]);
    await svc.activarCiclo('t1', 'c-2627', ADMIN);
    expect(prisma.cicloEscolar.update).toHaveBeenCalled();
  });

  it('«hoy» es el día de México: a las 8 de la noche local un ciclo que termina hoy todavía se activa', async () => {
    jest.setSystemTime(new Date('2026-12-06T02:00:00.000Z')); // 20:00 del 5 de diciembre en México
    try {
      const { prisma, svc } = armar({ ciclo: { ...CICLO_2627, termina: dia('2026-12-05') } });
      prisma.cicloEscolar.findMany.mockResolvedValue([]);
      await svc.activarCiclo('t1', 'c-2627', ADMIN);
      expect(prisma.cicloEscolar.update).toHaveBeenCalled();
      // y el 6 ya sí terminó
      jest.setSystemTime(new Date('2026-12-06T18:00:00.000Z'));
      const manana = armar({ ciclo: { ...CICLO_2627, termina: dia('2026-12-05') } });
      expect(await error(manana.svc.activarCiclo('t1', 'c-2627', ADMIN))).toBeInstanceOf(ConflictException);
    } finally {
      jest.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
    }
  });

  it('activar el que ya es vigente no toca nada', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2526 });
    const r = await svc.activarCiclo('t1', 'c-2526', ADMIN);
    expect(r.cerrados).toEqual([]);
    expect(prisma.cicloEscolar.updateMany).not.toHaveBeenCalled();
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('un ciclo cerrado no vuelve a abrirse', async () => {
    const { prisma, svc } = armar({ ciclo: { ...CICLO_2526, vigente: false, cerradoEn: new Date() } });
    const e = await error(svc.activarCiclo('t1', 'c-2526', ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    expect(prisma.cicloEscolar.updateMany).not.toHaveBeenCalled();
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('cerrar toma el mismo candado que activar: no pueden dejar un ciclo vigente y cerrado a la vez', async () => {
    const { prisma, candado, svc } = armar({ ciclo: CICLO_2526 });
    await svc.cerrarCiclo('t1', 'c-2526', ADMIN);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(candado).toHaveBeenCalledTimes(1);
    // la MISMA llave que usa activar: si fueran distintas no se excluirían
    expect(JSON.stringify(candado.mock.calls[0])).toContain('ciclos:t1');
    expect(candado.mock.invocationCallOrder[0]).toBeLessThan(prisma.cicloEscolar.update.mock.invocationCallOrder[0]);
  });

  it('si el candado no se consigue a tiempo (P2028) el error dice que se intente otra vez, no un 500', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2526 });
    prisma.$transaction.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'P2028' }));
    expect(await error(svc.cerrarCiclo('t1', 'c-2526', ADMIN))).toBeInstanceOf(ServiceUnavailableException);
  });

  it('las transacciones de ciclos esperan el candado más que el tiempo por omisión de Prisma', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2526 });
    await svc.cerrarCiclo('t1', 'c-2526', ADMIN);
    const opciones = prisma.$transaction.mock.calls[0][1] as { maxWait: number; timeout: number };
    expect(opciones.maxWait).toBeGreaterThan(2000);
    expect(opciones.timeout).toBeGreaterThan(5000);
  });

  it('cerrar deja al colegio sin ciclo vigente y es idempotente', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_2526 });
    await svc.cerrarCiclo('t1', 'c-2526', ADMIN);
    expect(prisma.cicloEscolar.update.mock.calls[0][0].data).toEqual({ vigente: false, cerradoEn: expect.any(Date) });

    const otro = armar({ ciclo: { ...CICLO_2526, vigente: false, cerradoEn: new Date() } });
    await otro.svc.cerrarCiclo('t1', 'c-2526', ADMIN);
    expect(otro.prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });

  it('una dirección acotada no activa ni cierra ciclos', async () => {
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA });
    expect(await error(svc.activarCiclo('t1', 'c-2627', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.cerrarCiclo('t1', 'c-2627', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.cicloEscolar.update).not.toHaveBeenCalled();
  });
});

describe('crear un grupo', () => {
  it('arma el nombre con nivel, grado y letra y lo guarda con su cupo', async () => {
    const { prisma, svc } = armar();
    await svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 3, letra: 'b', cupo: 28 }, ADMIN);
    expect(prisma.grupoEscolar.create.mock.calls[0][0].data).toEqual({
      tenantId: 't1',
      cicloId: 'c-2627',
      nombre: '3o Primaria B',
      nivel: 'PRIMARIA',
      grado: 3,
      letra: 'B',
      cupo: 28,
      programaId: null,
    });
  });

  it('el cupo es opcional: sin él no hay tope', async () => {
    const { prisma, svc } = armar();
    await svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN);
    expect(prisma.grupoEscolar.create.mock.calls[0][0].data.cupo).toBeNull();
  });

  it.each([
    ['grado fuera de rango', { nivel: 'PRIMARIA', grado: 7, letra: 'A' }],
    ['sin letra fuera de universidad', { nivel: 'SECUNDARIA', grado: 1 }],
    ['letra de dos caracteres', { nivel: 'PRIMARIA', grado: 1, letra: 'AB' }],
    ['cupo en cero', { nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 0 }],
    ['cupo desorbitado', { nivel: 'PRIMARIA', grado: 1, letra: 'A', cupo: 5000 }],
  ])('rechaza %s y no escribe', async (_n, dto) => {
    const { prisma, svc } = armar();
    const e = await error(svc.crearGrupo('t1', { cicloId: 'c-2627', ...dto } as never, ADMIN));
    expect(e).toBeInstanceOf(BadRequestException);
    expect(prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('un nombre que ya existe en el ciclo es 409, y si está archivado dice que se restaure', async () => {
    const vivo = armar({ igual: { archivadoEn: null } });
    const e1 = (await error(
      vivo.svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN),
    )) as Error;
    expect(e1).toBeInstanceOf(ConflictException);
    expect(e1.message).not.toContain('archivado');

    const archivado = armar({ igual: { archivadoEn: new Date() } });
    const e2 = (await error(
      archivado.svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN),
    )) as Error;
    expect(e2).toBeInstanceOf(ConflictException);
    expect(e2.message).toContain('restáuralo');
  });

  it('no agrega grupos a un ciclo cerrado', async () => {
    const { prisma, svc } = armar({ ciclo: { ...CICLO_2526, cerradoEn: new Date() } });
    const e = await error(svc.crearGrupo('t1', { cicloId: 'c-2526', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    expect(prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('un ciclo de otro plantel es 404', async () => {
    const { prisma, svc } = armar({ ciclo: null });
    const e = await error(svc.crearGrupo('t1', { cicloId: 'ajeno', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN));
    expect(e).toBeInstanceOf(NotFoundException);
    expect(prisma.cicloEscolar.findFirst.mock.calls[0][0].where).toEqual({ id: 'ajeno', tenantId: 't1' });
    expect(prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('dos altas a la vez del mismo grupo: la que pierde la carrera de la base recibe 409, no 500', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    const e = await error(svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    // cualquier otro error de la base sigue siendo error
    prisma.grupoEscolar.create.mockRejectedValueOnce(new Error('se cayó la base'));
    const otro = await error(svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'B' }, ADMIN));
    expect(otro).not.toBeInstanceOf(ConflictException);
  });

  it('universidad pide carrera, y la carrera da el nombre; los demás niveles no admiten carrera', async () => {
    const { prisma, svc } = armar({ ciclo: CICLO_SUP });
    await svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'UNIVERSIDAD', grado: 2, programaId: 'prog-isc' }, ADMIN);
    expect(prisma.grupoEscolar.create.mock.calls[0][0].data).toMatchObject({
      nombre: 'Ingeniería en Sistemas 2o cuatrimestre',
      programaId: 'prog-isc',
      letra: null,
    });

    expect(
      await error(svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'UNIVERSIDAD', grado: 2 }, ADMIN)),
    ).toBeInstanceOf(BadRequestException);
    expect(
      await error(
        svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A', programaId: 'prog-isc' }, ADMIN),
      ),
    ).toBeInstanceOf(BadRequestException);
  });

  it('una carrera de otro plantel o apagada es 404', async () => {
    const { svc } = armar({ programa: null, ciclo: CICLO_SUP });
    const e = await error(svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'UNIVERSIDAD', grado: 1, programaId: 'ajena' }, ADMIN));
    expect(e).toBeInstanceOf(NotFoundException);
  });
});

describe('crear un grupo siendo dirección acotada', () => {
  it('dentro de su nivel sí', async () => {
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA });
    await svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, DIRECTOR);
    expect(prisma.grupoEscolar.create).toHaveBeenCalled();
  });

  it('en otro nivel es 403 y no escribe', async () => {
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA });
    const e = await error(svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'SECUNDARIA', grado: 1, letra: 'A' }, DIRECTOR));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('una coordinadora de carrera solo crea grupos de SU carrera', async () => {
    const suya = armar({ alcance: CARRERA_ISC, ciclo: CICLO_SUP });
    await suya.svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'UNIVERSIDAD', grado: 1, programaId: 'prog-isc' }, DIRECTOR);
    expect(suya.prisma.grupoEscolar.create).toHaveBeenCalled();

    const ajena = armar({ alcance: CARRERA_ISC, programa: { id: 'prog-lic', nombre: 'Derecho' }, ciclo: CICLO_SUP });
    const e = await error(
      ajena.svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'UNIVERSIDAD', grado: 1, programaId: 'prog-lic' }, DIRECTOR),
    );
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(ajena.prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('sin nivel ni carrera asignados: 403 con el mensaje que dice qué hacer, en todas las operaciones', async () => {
    const { prisma, svc } = armar({ alcance: [] });
    const dto = { cicloId: 'c-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' } as never;
    for (const p of [
      svc.crearGrupo('t1', dto, DIRECTOR),
      svc.editarGrupo('t1', 'g1', { cupo: 20 }, DIRECTOR),
      svc.archivarGrupo('t1', 'g1', DIRECTOR),
      svc.restaurarGrupo('t1', 'g1', DIRECTOR),
      svc.resumen('t1', DIRECTOR),
    ]) {
      const e = (await error(p)) as Error;
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.message).toBe(MENSAJE_DIRECCION_SIN_ALCANCE);
    }
    expect(prisma.grupoEscolar.create).not.toHaveBeenCalled();
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });
});

describe('editar un grupo', () => {
  it('cambiar el grado rehace el nombre', async () => {
    const { prisma, svc } = armar();
    await svc.editarGrupo('t1', 'g1', { grado: 2 }, ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'g1' },
      data: { nombre: '2o Primaria A', grado: 2, letra: 'A', cupo: 30 },
    });
  });

  it('cambiar solo el cupo no toca el nombre', async () => {
    const { prisma, svc } = armar();
    await svc.editarGrupo('t1', 'g1', { cupo: 35 }, ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0].data).toMatchObject({ nombre: '1o Primaria A', cupo: 35 });
    // no hay choque de nombre que revisar si el nombre no cambió
    expect(prisma.grupoEscolar.findFirst).toHaveBeenCalledTimes(1);
  });

  it('quitar el cupo (null) deja el grupo sin tope', async () => {
    const { prisma, svc } = armar();
    await svc.editarGrupo('t1', 'g1', { cupo: null }, ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0].data.cupo).toBeNull();
  });

  it('el cupo no baja de los alumnos activos', async () => {
    const { prisma, svc } = armar({ grupo: grupo({ _count: { cursos: 2, alumnos: 25 } }) });
    const e = (await error(svc.editarGrupo('t1', 'g1', { cupo: 20 }, ADMIN))) as Error;
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.message).toContain('25 alumnos activos');
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
    // igual al número de alumnos sí cabe
    await svc.editarGrupo('t1', 'g1', { cupo: 25 }, ADMIN);
    expect(prisma.grupoEscolar.update).toHaveBeenCalled();
  });

  it('renombrar hacia un grupo que ya existe en el ciclo es 409, y la búsqueda excluye al propio grupo', async () => {
    const { prisma, svc } = armar({ igual: { archivadoEn: null } });
    const e = await error(svc.editarGrupo('t1', 'g1', { letra: 'B' }, ADMIN));
    expect(e).toBeInstanceOf(ConflictException);
    const busqueda = prisma.grupoEscolar.findFirst.mock.calls.find((c) => !c[0].include)![0];
    expect(busqueda.where).toMatchObject({ cicloId: 'c-2627', nombre: '1o Primaria B', id: { not: 'g1' } });
  });

  it('no cambia el nivel de un grupo con alumnos o con cursos', async () => {
    const conAlumnos = armar({ grupo: grupo({ _count: { cursos: 0, alumnos: 1 } }) });
    expect(await error(conAlumnos.svc.editarGrupo('t1', 'g1', { nivel: 'SECUNDARIA' }, ADMIN))).toBeInstanceOf(
      BadRequestException,
    );
    const conCursos = armar({ grupo: grupo({ _count: { cursos: 1, alumnos: 0 } }) });
    expect(await error(conCursos.svc.editarGrupo('t1', 'g1', { nivel: 'SECUNDARIA' }, ADMIN))).toBeInstanceOf(
      BadRequestException,
    );
    // vacío sí puede cambiar de nivel
    const vacio = armar();
    await vacio.svc.editarGrupo('t1', 'g1', { nivel: 'SECUNDARIA' }, ADMIN);
    expect(vacio.prisma.grupoEscolar.update.mock.calls[0][0].data).toMatchObject({ nombre: '1o Secundaria A', nivel: 'SECUNDARIA' });
  });

  it('un grupo anterior a la estructura (sin grado) pide el grado para renombrarse, pero deja cambiar el cupo', async () => {
    const viejo = grupo({ nombre: 'Primero A', grado: null, letra: null, cupo: null });
    const { prisma, svc } = armar({ grupo: viejo });
    expect(await error(svc.editarGrupo('t1', 'g1', { letra: 'B' }, ADMIN))).toBeInstanceOf(BadRequestException);
    await svc.editarGrupo('t1', 'g1', { cupo: 30 }, ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0].data).toMatchObject({ nombre: 'Primero A', cupo: 30 });
  });

  it('un grupo archivado no se edita hasta restaurarlo', async () => {
    const { prisma, svc } = armar({ grupo: grupo({ archivadoEn: new Date() }) });
    expect(await error(svc.editarGrupo('t1', 'g1', { cupo: 20 }, ADMIN))).toBeInstanceOf(ConflictException);
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('un grupo de otro plantel es 404', async () => {
    const { prisma, svc } = armar({ grupo: null });
    expect(await error(svc.editarGrupo('t1', 'ajeno', { cupo: 20 }, ADMIN))).toBeInstanceOf(NotFoundException);
    expect(await error(svc.archivarGrupo('t1', 'ajeno', ADMIN))).toBeInstanceOf(NotFoundException);
    expect(await error(svc.restaurarGrupo('t1', 'ajeno', ADMIN))).toBeInstanceOf(NotFoundException);
    // el 404 sale de buscar con el plantel de quien pide
    expect(prisma.grupoEscolar.findFirst).toHaveBeenCalledTimes(3);
    for (const [args] of prisma.grupoEscolar.findFirst.mock.calls) {
      expect(args.where).toEqual({ id: 'ajeno', tenantId: 't1' });
    }
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('los grupos de un ciclo cerrado no se editan ni se archivan', async () => {
    const cerrado = { ciclo: { nombre: '2025-2026', cerradoEn: new Date() } };
    const { prisma, svc } = armar({ grupo: grupo(cerrado) });
    expect(await error(svc.editarGrupo('t1', 'g1', { cupo: 20 }, ADMIN))).toBeInstanceOf(ConflictException);
    expect(await error(svc.archivarGrupo('t1', 'g1', ADMIN))).toBeInstanceOf(ConflictException);
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('dos ediciones a la vez que chocan en nombre: 409 y no 500', async () => {
    const { prisma, svc } = armar();
    prisma.grupoEscolar.update.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await error(svc.editarGrupo('t1', 'g1', { grado: 2 }, ADMIN))).toBeInstanceOf(ConflictException);
  });

  it('un grupo viejo de universidad sin carrera deja ponerle cupo sin pedir carrera primero', async () => {
    const viejo = grupo({ nivel: 'UNIVERSIDAD', nombre: 'Ingeniería', grado: null, letra: null, cupo: null, programaId: null });
    const { prisma, svc } = armar({ grupo: viejo });
    await svc.editarGrupo('t1', 'g1', { cupo: 40 }, ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0].data).toMatchObject({ nombre: 'Ingeniería', cupo: 40, programaId: null });
    expect(prisma.programaAcademico.findFirst).not.toHaveBeenCalled();
    // pero cambiarle el grado sí pide la carrera
    const cambia = armar({ grupo: viejo });
    expect(await error(cambia.svc.editarGrupo('t1', 'g1', { grado: 2 }, ADMIN))).toBeInstanceOf(BadRequestException);
  });

  it('la dirección acotada no edita un grupo de otro nivel ni lo saca de su nivel', async () => {
    const ajeno = armar({ alcance: NIVEL_PRIMARIA, grupo: grupo({ nivel: 'SECUNDARIA', nombre: '1o Secundaria A' }) });
    expect(await error(ajeno.svc.editarGrupo('t1', 'g1', { cupo: 20 }, DIRECTOR))).toBeInstanceOf(ForbiddenException);

    const sacarlo = armar({ alcance: NIVEL_PRIMARIA });
    expect(await error(sacarlo.svc.editarGrupo('t1', 'g1', { nivel: 'SECUNDARIA' }, DIRECTOR))).toBeInstanceOf(
      ForbiddenException,
    );
    expect(sacarlo.prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });
});

describe('archivar y restaurar', () => {
  it('archiva un grupo vacío', async () => {
    const { prisma, svc } = armar();
    await svc.archivarGrupo('t1', 'g1', ADMIN);
    expect(prisma.grupoEscolar.update.mock.calls[0][0]).toEqual({ where: { id: 'g1' }, data: { archivadoEn: expect.any(Date) } });
  });

  it('no archiva uno con alumnos activos ni con cursos, y dice cuántos', async () => {
    const conAlumnos = armar({ grupo: grupo({ _count: { cursos: 0, alumnos: 1 } }) });
    const e1 = (await error(conAlumnos.svc.archivarGrupo('t1', 'g1', ADMIN))) as Error;
    expect(e1).toBeInstanceOf(ConflictException);
    expect(e1.message).toContain('1 alumno activo');

    const conCursos = armar({ grupo: grupo({ _count: { cursos: 3, alumnos: 0 } }) });
    const e2 = (await error(conCursos.svc.archivarGrupo('t1', 'g1', ADMIN))) as Error;
    expect(e2).toBeInstanceOf(ConflictException);
    expect(e2.message).toContain('3 cursos');
    expect(conAlumnos.prisma.grupoEscolar.update).not.toHaveBeenCalled();
    expect(conCursos.prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('archivar uno ya archivado no hace nada', async () => {
    const { prisma, svc } = armar({ grupo: grupo({ archivadoEn: new Date() }) });
    await svc.archivarGrupo('t1', 'g1', ADMIN);
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('restaurar quita la marca, salvo que su ciclo ya esté cerrado', async () => {
    const ok = armar({ grupo: grupo({ archivadoEn: new Date() }) });
    await ok.svc.restaurarGrupo('t1', 'g1', ADMIN);
    expect(ok.prisma.grupoEscolar.update.mock.calls[0][0].data).toEqual({ archivadoEn: null });

    const cerrado = armar({ grupo: grupo({ archivadoEn: new Date(), ciclo: { nombre: '2025-2026', cerradoEn: new Date() } }) });
    expect(await error(cerrado.svc.restaurarGrupo('t1', 'g1', ADMIN))).toBeInstanceOf(ConflictException);
    expect(cerrado.prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('la dirección acotada no archiva ni restaura grupos de otro nivel', async () => {
    const g = grupo({ nivel: 'SECUNDARIA', nombre: '1o Secundaria A', archivadoEn: new Date() });
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA, grupo: g });
    expect(await error(svc.archivarGrupo('t1', 'g1', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.restaurarGrupo('t1', 'g1', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });
});

describe('resumen', () => {
  const crudo = (extra: Record<string, unknown>) => ({
    id: 'g',
    cicloId: 'c-2627',
    nombre: 'X',
    nivel: 'PRIMARIA',
    grado: 1,
    letra: 'A',
    cupo: null,
    programaId: null,
    archivadoEn: null,
    programa: null,
    _count: { cursos: 1, alumnos: 12 },
    ...extra,
  });

  it('administración ve todo y puede gestionar ciclos; cuenta los grupos vivos de cada ciclo', async () => {
    const { prisma, svc } = armar({ ciclos: [CICLO_2627] });
    prisma.grupoEscolar.findMany.mockResolvedValue([
      crudo({ id: 'g1' }),
      crudo({ id: 'g2', nivel: 'SECUNDARIA' }),
      crudo({ id: 'g3', archivadoEn: new Date() }),
    ]);
    const r = await svc.resumen('t1', ADMIN);
    expect(r.puedeGestionarCiclos).toBe(true);
    expect(r.alcance).toBeNull();
    expect(r.ciclos[0].grupos).toBe(2);
    expect(r.grupos).toHaveLength(3);
    expect(r.grupos[0]).toMatchObject({ id: 'g1', alumnos: 12, cursos: 1, programa: null });
    expect(r.grupos[0]).not.toHaveProperty('_count');
  });

  it('la dirección con nivel ve solo su recorte y no gestiona ciclos', async () => {
    const { prisma, svc } = armar({ alcance: NIVEL_PRIMARIA, ciclos: [CICLO_2627] });
    prisma.grupoEscolar.findMany.mockResolvedValue([crudo({ id: 'g1' }), crudo({ id: 'g2', nivel: 'SECUNDARIA' })]);
    const r = await svc.resumen('t1', DIRECTOR);
    expect(r.puedeGestionarCiclos).toBe(false);
    expect(r.alcance).toEqual({ niveles: ['PRIMARIA'], programaIds: [] });
    expect(r.grupos.map((g) => g.id)).toEqual(['g1']);
    expect(r.ciclos[0].grupos).toBe(1);
  });

  it('una dirección de carrera solo recibe sus carreras para elegir; la de nivel universidad, todas', async () => {
    const carrera = armar({ alcance: CARRERA_ISC });
    carrera.prisma.programaAcademico.findMany.mockResolvedValue([
      { id: 'prog-isc', nombre: 'Sistemas', clave: 'ISC' },
      { id: 'prog-lic', nombre: 'Derecho', clave: 'LIC' },
    ]);
    const r1 = await carrera.svc.resumen('t1', DIRECTOR);
    expect(r1.programas.map((p) => p.id)).toEqual(['prog-isc']);
    expect(r1.alcance).toEqual({ niveles: [], programaIds: ['prog-isc'] });

    const nivelU = armar({ alcance: [{ papel: 'COORDINADOR_NIVEL', nivel: 'UNIVERSIDAD', programaId: null }] });
    nivelU.prisma.programaAcademico.findMany.mockResolvedValue([
      { id: 'prog-isc', nombre: 'Sistemas', clave: 'ISC' },
      { id: 'prog-lic', nombre: 'Derecho', clave: 'LIC' },
    ]);
    expect((await nivelU.svc.resumen('t1', DIRECTOR)).programas).toHaveLength(2);
  });

  it('todas las consultas van acotadas al plantel', async () => {
    const { prisma, svc } = armar();
    await svc.resumen('t1', ADMIN);
    expect(prisma.cicloEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
    expect(prisma.programaAcademico.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 't1' });
  });
});

describe('un ciclo por calendario (docs/SPEC-CALENDARIOS.md)', () => {
  const SUP_2627 = CICLO_SUP;

  it('el primer ciclo de universidad nace vigente aunque el escolar ya tenga el suyo, y sus fechas no chocan', async () => {
    const { prisma, svc } = armar({ ciclos: [{ ...CICLO_2627, vigente: true }] });
    await svc.crearCiclo(
      't1',
      { nombre: '2026-2027 · Universidad', inicia: '2026-08-10', termina: '2027-06-30', calendario: 'SUPERIOR' },
      ADMIN,
    );
    expect(prisma.cicloEscolar.create.mock.calls[0][0].data).toMatchObject({ calendario: 'SUPERIOR', vigente: true });
  });

  it('sin calendario, el ciclo es del escolar (SEP), como siempre', async () => {
    const { prisma, svc } = armar({ ciclos: [] });
    await svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-24', termina: '2027-07-16' }, ADMIN);
    expect(prisma.cicloEscolar.create.mock.calls[0][0].data.calendario).toBe('ESCOLAR_SEP');
  });

  it('el nombre sigue siendo único en todo el plantel', async () => {
    const { prisma, svc } = armar({ ciclos: [{ ...CICLO_2627, vigente: true }] });
    const e = await error(
      svc.crearCiclo('t1', { nombre: '2026-2027', inicia: '2026-08-10', termina: '2027-06-30', calendario: 'SUPERIOR' }, ADMIN),
    );
    expect(e).toBeInstanceOf(ConflictException);
    expect(prisma.cicloEscolar.create).not.toHaveBeenCalled();
  });

  it('activar uno de universidad solo cierra el vigente de universidad, con el candado de su calendario', async () => {
    const { prisma, candado, svc } = armar({ ciclo: SUP_2627 });
    await svc.activarCiclo('t1', 's-2627', ADMIN);
    const donde = prisma.cicloEscolar.updateMany.mock.calls[0][0].where;
    expect(donde).toMatchObject({ tenantId: 't1', calendario: 'SUPERIOR', vigente: true });
    expect(String(candado.mock.calls[0].slice(1))).toContain('ciclos:t1:SUPERIOR');
  });

  it('un grupo de universidad no entra a un ciclo escolar, ni uno de primaria al de universidad', async () => {
    const escolar = armar();
    const e1 = (await error(
      escolar.svc.crearGrupo('t1', { cicloId: 'c-2627', nivel: 'UNIVERSIDAD', grado: 1, letra: 'A', programaId: 'prog-isc' } as never, ADMIN),
    )) as Error;
    expect(e1).toBeInstanceOf(BadRequestException);
    expect(e1.message).toContain('universidad');
    expect(escolar.prisma.grupoEscolar.create).not.toHaveBeenCalled();

    const superior = armar({ ciclo: SUP_2627 });
    const e2 = await error(superior.svc.crearGrupo('t1', { cicloId: 's-2627', nivel: 'PRIMARIA', grado: 1, letra: 'A' }, ADMIN));
    expect(e2).toBeInstanceOf(BadRequestException);
    expect(superior.prisma.grupoEscolar.create).not.toHaveBeenCalled();
  });

  it('la pantalla recibe una pestaña por calendario que el colegio usa', async () => {
    const { prisma, svc } = armar({ ciclos: [CICLO_2627, SUP_2627] });
    const r = await svc.resumen('t1', ADMIN);
    expect(r.calendarios.map((c) => c.calendario)).toEqual(['ESCOLAR_SEP', 'SUPERIOR']);
    expect(prisma.cicloEscolar.findMany).toHaveBeenCalled();
  });
});
