import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { ColegiaturasService } from './colegiaturas.service';

/** CAJA — historial de pagos, corte del día, recibo para reimprimir y anulación. */

const admin = { id: 'u-adm', rol: 'ADMIN', email: 'a@x.mx', tenantId: 't1' } as UsuarioActual;
const rector = {
  id: 'u-rec',
  rol: 'DIRECTOR',
  rolReal: 'RECTOR',
  email: 'r@x.mx',
  tenantId: 't1',
} as UsuarioActual;
// La caja entra a estas rutas «como» dirección: el servicio ve rol DIRECTOR y rolReal CAJA.
const caja = {
  id: 'u-caja',
  rol: 'DIRECTOR',
  rolReal: 'CAJA',
  email: 'c@x.mx',
  tenantId: 't1',
  nombre: 'Gilberto Núñez',
} as UsuarioActual;
const tutor = {
  id: 'u-tut',
  rol: 'TUTOR',
  email: 't@x.mx',
  tenantId: 't1',
  tutorId: 'tu-1',
} as UsuarioActual;

// 13:00 de México del 5 de diciembre (19:00 UTC).
const AHORA = new Date('2026-12-05T19:00:00Z');
const HOY_10 = new Date('2026-12-05T16:00:00Z');
const AYER = new Date('2026-12-04T20:00:00Z');

const fila = (over: Record<string, unknown> = {}) => ({
  id: 'pg-1',
  tenantId: 't1',
  folio: 657,
  medio: 'EFECTIVO',
  estado: 'PAGADO',
  montoCentavos: 1_053_500,
  recibidoCentavos: 1_100_000,
  pagadoEn: HOY_10,
  creadoEn: HOY_10,
  referenciaExterna: null,
  usuarioId: 'u-caja',
  anuladoEn: null,
  anuladoPorId: null,
  motivoAnulacion: null,
  moneda: 'MXN',
  tenant: { nombre: 'Colegio Demo' },
  lineas: [
    {
      cargoId: 'c-1',
      baseCentavos: 450_000,
      descuentoCentavos: 0,
      recargoCentavos: 45_000,
      totalCentavos: 495_000,
      cargo: {
        alumnoId: 'al-1',
        descripcion: 'Colegiatura octubre',
        alumno: { persona: { nombre: 'Sofía Rojas Castillo' } },
      },
    },
    {
      cargoId: 'c-2',
      baseCentavos: 450_000,
      descuentoCentavos: 0,
      recargoCentavos: 108_500,
      totalCentavos: 558_500,
      cargo: {
        alumnoId: 'al-1',
        descripcion: 'Colegiatura noviembre',
        alumno: { persona: { nombre: 'Sofía Rojas Castillo' } },
      },
    },
  ],
  ...over,
});

function armar() {
  const tx: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    pagoColegio: {
      findFirst: jest.fn().mockResolvedValue(fila()),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    cargoFamilia: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
  };
  const prisma: any = {
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    pagoColegio: {
      findFirst: jest.fn().mockResolvedValue(fila()),
      findMany: jest.fn().mockResolvedValue([fila()]),
      count: jest.fn().mockResolvedValue(1),
      groupBy: jest.fn(),
    },
    usuario: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'u-caja', nombre: 'Gilberto Núñez' },
        { id: 'u-adm', nombre: 'Ana Admin' },
      ]),
    },
    tenant: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Colegio Demo' }) },
  };
  prisma.pagoColegio.groupBy.mockImplementation(({ by }: { by: string[] }) =>
    Promise.resolve(
      by[0] === 'estado'
        ? [{ estado: 'PAGADO', _count: { _all: 1 }, _sum: { montoCentavos: 1_053_500 } }]
        : [{ usuarioId: 'u-caja', _count: { _all: 1 } }],
    ),
  );
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  return { prisma, tx, bitacora, svc: new ColegiaturasService(prisma, bitacora as never) };
}

describe('Caja · anular un cobro', () => {
  it('administración anula con motivo: el pago se conserva ANULADO y los cargos vuelven a pendiente', async () => {
    const { tx, bitacora, svc } = armar();
    const r = await svc.anular('t1', admin, 'pg-1', 'Se cobró dos veces por error', AHORA);
    expect(r).toEqual({ anulado: true, folio: 'R-000657', cargosReabiertos: 2 });
    // El pago NO se borra: cambia de estado con quién, cuándo y por qué.
    expect(tx.pagoColegio.updateMany).toHaveBeenCalledWith({
      where: { id: 'pg-1', tenantId: 't1', estado: 'PAGADO' },
      data: {
        estado: 'ANULADO',
        anuladoEn: AHORA,
        anuladoPorId: 'u-adm',
        motivoAnulacion: 'Se cobró dos veces por error',
      },
    });
    expect(tx.cargoFamilia.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['c-1', 'c-2'] }, tenantId: 't1', estado: 'PAGADO' },
      data: { estado: 'PENDIENTE', pagadoEn: null },
    });
    expect(tx.$executeRaw).toHaveBeenCalled(); // el candado de cobro del plantel
    // Queda en la bitácora como las demás acciones de dinero, con el motivo.
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'colegiaturas.anular',
        detalle: expect.objectContaining({
          pagoId: 'pg-1',
          folio: 'R-000657',
          montoCentavos: 1_053_500,
          cargosReabiertos: 2,
          motivo: 'Se cobró dos veces por error',
        }),
      }),
    );
  });

  it('sin motivo (o de menos de 8 letras) no anula nada', async () => {
    const { prisma, svc } = armar();
    for (const motivo of ['', '   ', 'error']) {
      await expect(svc.anular('t1', admin, 'pg-1', motivo, AHORA)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('un cobro ya anulado no se anula otra vez (409)', async () => {
    const { tx, svc } = armar();
    tx.pagoColegio.findFirst.mockResolvedValue(fila({ estado: 'ANULADO' }));
    await expect(
      svc.anular('t1', admin, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.pagoColegio.updateMany).not.toHaveBeenCalled();
  });

  it('un pago en línea no se anula en caja: se devuelve desde la pasarela', async () => {
    const { tx, svc } = armar();
    tx.pagoColegio.findFirst.mockResolvedValue(fila({ medio: 'STRIPE', usuarioId: 'u-tut' }));
    await expect(
      svc.anular('t1', admin, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.cargoFamilia.updateMany).not.toHaveBeenCalled();
  });

  it('un pago de otro colegio no existe para este (404)', async () => {
    const { tx, svc } = armar();
    tx.pagoColegio.findFirst.mockResolvedValue(null);
    await expect(
      svc.anular('t1', admin, 'pg-x', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.pagoColegio.findFirst.mock.calls[0][0].where).toEqual({ id: 'pg-x', tenantId: 't1' });
  });

  it('la familia o un docente no anulan (solo cobranza)', async () => {
    const { prisma, svc } = armar();
    await expect(
      svc.anular('t1', tutor, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('la caja anula SU cobro de HOY', async () => {
    const { svc } = armar();
    await expect(
      svc.anular('t1', caja, 'pg-1', 'Me equivoqué de alumno', AHORA),
    ).resolves.toMatchObject({ anulado: true });
  });

  it('la caja no anula el cobro de otra cajera ni el de ayer; rectoría sí', async () => {
    const { tx, svc } = armar();
    tx.pagoColegio.findFirst.mockResolvedValue(fila({ usuarioId: 'u-otra' }));
    await expect(
      svc.anular('t1', caja, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    tx.pagoColegio.findFirst.mockResolvedValue(fila({ pagadoEn: AYER }));
    await expect(
      svc.anular('t1', caja, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.pagoColegio.updateMany).not.toHaveBeenCalled();
    // Rectoría (entra como dirección) anula aunque sea de ayer y de otra cajera.
    tx.pagoColegio.findFirst.mockResolvedValue(fila({ pagadoEn: AYER, usuarioId: 'u-otra' }));
    await expect(
      svc.anular('t1', rector, 'pg-1', 'Corrección autorizada', AHORA),
    ).resolves.toMatchObject({ anulado: true });
  });

  it('el día se mide en la zona del colegio, no en UTC', async () => {
    const { tx, svc } = armar();
    // Cobrado a las 21:30 de México del 5 (03:30 UTC del 6), anulado a las 23:00 de México: mismo día local.
    tx.pagoColegio.findFirst.mockResolvedValue(
      fila({ pagadoEn: new Date('2026-12-06T03:30:00Z') }),
    );
    await expect(
      svc.anular('t1', caja, 'pg-1', 'Motivo suficiente', new Date('2026-12-06T05:00:00Z')),
    ).resolves.toMatchObject({ anulado: true });
  });

  it('si dos personas anulan a la vez, la segunda recibe 409 y los cargos no se tocan', async () => {
    const { tx, svc } = armar();
    tx.pagoColegio.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      svc.anular('t1', admin, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.cargoFamilia.updateMany).not.toHaveBeenCalled();
  });

  it('si un cargo ya no está pagado, la transacción falla entera y no se registra nada', async () => {
    const { tx, bitacora, svc } = armar();
    tx.cargoFamilia.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      svc.anular('t1', admin, 'pg-1', 'Motivo suficiente', AHORA),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(bitacora.registrar).not.toHaveBeenCalled();
  });
});

describe('Caja · historial de pagos', () => {
  it('por omisión trae lo cobrado y lo anulado del plantel, de 25 en 25, con quién cobró', async () => {
    const { prisma, svc } = armar();
    const r = await svc.pagos('t1', caja, {}, AHORA);
    const args = prisma.pagoColegio.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ tenantId: 't1', estado: { in: ['PAGADO', 'ANULADO'] } });
    expect(args).toMatchObject({ skip: 0, take: 25 });
    expect(r).toMatchObject({
      total: 1,
      pagina: 1,
      porPagina: 25,
      paginas: 1,
      totales: { cobrados: { pagos: 1, centavos: 1_053_500 }, anulados: { pagos: 0, centavos: 0 } },
      cajeros: [{ id: 'u-caja', nombre: 'Gilberto Núñez' }],
    });
    expect(r.items[0]).toMatchObject({
      folio: 'R-000657',
      medio: 'EFECTIVO',
      montoCentavos: 1_053_500,
      cajero: { id: 'u-caja', nombre: 'Gilberto Núñez' },
      alumnos: ['Sofía Rojas Castillo'],
      conceptos: ['Colegiatura octubre', 'Colegiatura noviembre'],
      puedeAnular: true,
    });
  });

  it('ya no topa en 500: pagina con `pagina` y `porPagina` (máximo 100)', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.count.mockResolvedValue(430);
    const r = await svc.pagos('t1', admin, { pagina: '3', porPagina: '5000' }, AHORA);
    expect(prisma.pagoColegio.findMany.mock.calls[0][0]).toMatchObject({ skip: 200, take: 100 });
    expect(r).toMatchObject({ pagina: 3, porPagina: 100, total: 430, paginas: 5 });
  });

  it('filtra por días del colegio (inclusive), medio y cajera', async () => {
    const { prisma, svc } = armar();
    await svc.pagos(
      't1',
      admin,
      { desde: '2026-12-01', hasta: '2026-12-05', medio: 'EFECTIVO', cajeroId: 'u-caja' },
      AHORA,
    );
    const w = prisma.pagoColegio.findMany.mock.calls[0][0].where;
    // De las 00:00 del 1 a las 00:00 del 6 en México (06:00 UTC).
    expect(w.pagadoEn).toEqual({
      gte: new Date('2026-12-01T06:00:00Z'),
      lt: new Date('2026-12-06T06:00:00Z'),
    });
    expect(w).toMatchObject({ medio: 'EFECTIVO', usuarioId: 'u-caja' });
  });

  it('con `cajeroId` solo cuenta lo de ventanilla (en línea, el usuario es la familia)', async () => {
    const { prisma, svc } = armar();
    await svc.pagos('t1', admin, { cajeroId: 'u-caja' }, AHORA);
    expect(prisma.pagoColegio.findMany.mock.calls[0][0].where.medio).toEqual({
      in: ['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA'],
    });
  });

  it('busca por alumno, por nombre o por folio', async () => {
    const { prisma, svc } = armar();
    await svc.pagos('t1', admin, { alumnoId: 'al-1', q: 'R-000657' }, AHORA);
    const w = prisma.pagoColegio.findMany.mock.calls[0][0].where;
    expect(w.AND[0]).toEqual({ lineas: { some: { cargo: { alumnoId: 'al-1' } } } });
    expect(w.AND[1].OR[0]).toEqual({ folio: 657 });
    await svc.pagos('t1', admin, { q: 'sofia' }, AHORA);
    const w2 = prisma.pagoColegio.findMany.mock.calls[1][0].where;
    expect(w2.AND[0].OR).toHaveLength(1); // solo nombre: «sofia» no es un folio
  });

  it('un estado o un medio inventado es 400, no un filtro silencioso', async () => {
    const { svc } = armar();
    await expect(svc.pagos('t1', admin, { estado: 'BORRADO' }, AHORA)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.pagos('t1', admin, { medio: 'BITCOIN' }, AHORA)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('solo cobranza lo ve', async () => {
    const { svc } = armar();
    await expect(svc.pagos('t1', tutor, {}, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cada fila dice si ESTA persona puede anularla y por qué no', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findMany.mockResolvedValue([
      fila({ id: 'a' }),
      fila({ id: 'b', usuarioId: 'u-otra' }),
      fila({ id: 'c', pagadoEn: AYER }),
      fila({ id: 'd', medio: 'STRIPE', usuarioId: 'u-tut' }),
      fila({
        id: 'e',
        estado: 'ANULADO',
        anuladoEn: HOY_10,
        anuladoPorId: 'u-adm',
        motivoAnulacion: 'Error',
      }),
    ]);
    const { items } = await svc.pagos('t1', caja, {}, AHORA);
    expect(items.map((i) => i.puedeAnular)).toEqual([true, false, false, false, false]);
    expect(items[1].razonNoAnular).toMatch(/propios cobros/);
    expect(items[2].razonNoAnular).toMatch(/de hoy/);
    expect(items[3].razonNoAnular).toMatch(/pasarela/);
    expect(items[3].cajero).toBeNull(); // en línea no hubo cajera
    expect(items[4].anulacion).toMatchObject({
      motivo: 'Error',
      por: { id: 'u-adm', nombre: 'Ana Admin' },
    });
    const { items: deAdmin } = await svc.pagos('t1', admin, {}, AHORA);
    expect(deAdmin.map((i) => i.puedeAnular)).toEqual([true, true, true, false, false]);
  });
});

describe('Caja · recibo (reimprimir)', () => {
  it('lleva cajera, recibido y cambio, y se puede pedir después de cobrar', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue(fila());
    const r = await svc.recibo('t1', caja, 'pg-1');
    expect(r).toMatchObject({
      folio: 'R-000657',
      estado: 'PAGADO',
      colegio: 'Colegio Demo',
      cajero: 'Gilberto Núñez',
      totalCentavos: 1_053_500,
      recibidoCentavos: 1_100_000,
      cambioCentavos: 46_500,
      anulacion: null,
    });
    expect(r.lineas).toHaveLength(2);
  });

  it('un cobro anulado se sigue pudiendo ver (y reimprimir) con su sello y su motivo', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue(
      fila({
        estado: 'ANULADO',
        anuladoEn: HOY_10,
        anuladoPorId: 'u-adm',
        motivoAnulacion: 'Se cobró dos veces',
      }),
    );
    const r = await svc.recibo('t1', admin, 'pg-1');
    expect(r.estado).toBe('ANULADO');
    expect(r.anulacion).toEqual({ en: HOY_10, por: 'Ana Admin', motivo: 'Se cobró dos veces' });
  });

  it('sin «recibido» anotado (cobros anteriores, tarjeta) no inventa cambio', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue(fila({ recibidoCentavos: null }));
    const r = await svc.recibo('t1', admin, 'pg-1');
    expect(r.recibidoCentavos).toBeNull();
    expect(r.cambioCentavos).toBeNull();
  });

  it('en un pago en línea no sale «cajera» (el usuario es quien pagó)', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue(fila({ medio: 'STRIPE', usuarioId: 'u-tut' }));
    const r = await svc.recibo('t1', admin, 'pg-1');
    expect(r.cajero).toBeNull();
  });

  it('uno todavía sin acreditar sigue sin tener recibo', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findFirst.mockResolvedValue(fila({ estado: 'PENDIENTE', folio: null }));
    await expect(svc.recibo('t1', admin, 'pg-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Caja · corte del día', () => {
  it('mide el día del colegio y arma por medio, por cajera y los anulados aparte', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findMany.mockResolvedValue([
      fila({ id: 'a', montoCentavos: 300_000, pagadoEn: new Date('2026-12-05T15:00:00Z') }),
      fila({
        id: 'b',
        medio: 'TERMINAL',
        montoCentavos: 150_000,
        pagadoEn: new Date('2026-12-05T17:00:00Z'),
      }),
      fila({
        id: 'x',
        estado: 'ANULADO',
        montoCentavos: 120_000,
        pagadoEn: new Date('2026-12-05T16:00:00Z'),
        anuladoEn: new Date('2026-12-05T16:30:00Z'),
        anuladoPorId: 'u-adm',
        motivoAnulacion: 'Error de captura',
      }),
    ]);
    const c = await svc.corte('t1', caja, { dia: '2026-12-05' }, AHORA);
    const w = prisma.pagoColegio.findMany.mock.calls[0][0].where;
    expect(w.OR[0].pagadoEn).toEqual({
      gte: new Date('2026-12-05T06:00:00Z'),
      lt: new Date('2026-12-06T06:00:00Z'),
    });
    expect(c).toMatchObject({
      dia: '2026-12-05',
      colegio: 'Colegio Demo',
      generadoPor: { id: 'u-caja' },
      truncado: false,
      // Para elegir de quién es el corte, aunque ese día no haya cobrado nadie más.
      cajeros: [{ id: 'u-caja', nombre: 'Gilberto Núñez' }],
    });
    expect(c.porMedio.map((m) => [m.medio, m.pagos, m.centavos])).toEqual([
      ['EFECTIVO', 1, 300_000],
      ['TERMINAL', 1, 150_000],
      ['TRANSFERENCIA', 0, 0],
    ]);
    expect(c.totales).toMatchObject({
      pagos: 2,
      cobradoCentavos: 450_000,
      enCajaCentavos: 450_000,
      anulados: { pagos: 1, centavos: 120_000 },
    });
    expect(c.pagos.map((p) => p.id)).toEqual(['a', 'b']);
    expect(c.anulados).toMatchObject([
      {
        id: 'x',
        deOtroDia: false,
        anulacion: { motivo: 'Error de captura', por: { nombre: 'Ana Admin' } },
      },
    ]);
    expect(c.porCajero).toMatchObject([
      {
        cajeroId: 'u-caja',
        nombre: 'Gilberto Núñez',
        pagos: 2,
        centavos: 450_000,
        efectivoCentavos: 300_000,
      },
    ]);
  });

  it('sin `dia` es hoy del colegio, no de Greenwich (a las 20:00 de México ya es mañana en UTC)', async () => {
    const { prisma, svc } = armar();
    const c = await svc.corte('t1', admin, {}, new Date('2026-12-06T02:00:00Z'));
    expect(c.dia).toBe('2026-12-05');
    expect(prisma.pagoColegio.findMany.mock.calls[0][0].where.OR[0].pagadoEn.gte).toEqual(
      new Date('2026-12-05T06:00:00Z'),
    );
  });

  it('el corte de una cajera solo mira sus cobros de ventanilla', async () => {
    const { prisma, svc } = armar();
    await svc.corte('t1', admin, { dia: '2026-12-05', cajeroId: 'u-caja' }, AHORA);
    expect(prisma.pagoColegio.findMany.mock.calls[0][0].where).toMatchObject({
      usuarioId: 'u-caja',
      medio: { in: ['EFECTIVO', 'TERMINAL', 'TRANSFERENCIA'] },
    });
  });

  it('un día mal escrito es 400', async () => {
    const { svc } = armar();
    for (const dia of ['hoy', '05/12/2026', '2026-13-40']) {
      await expect(svc.corte('t1', admin, { dia }, AHORA)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
  });

  it('solo cobranza lo ve', async () => {
    const { svc } = armar();
    await expect(svc.corte('t1', tutor, {}, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('avisa si el día trae más de 2,000 cobros y recorta', async () => {
    const { prisma, svc } = armar();
    prisma.pagoColegio.findMany.mockResolvedValue(
      Array.from({ length: 2001 }, (_, i) => fila({ id: `p-${i}`, folio: i + 1 })),
    );
    const c = await svc.corte('t1', admin, { dia: '2026-12-05' }, AHORA);
    expect(c.truncado).toBe(true);
    expect(c.pagos).toHaveLength(2000);
  });
});
