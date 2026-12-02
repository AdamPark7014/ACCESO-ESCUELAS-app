import { BadRequestException, NotFoundException } from '@nestjs/common';
import { JornadaService } from './jornada.service';
import { JORNADA_POR_OMISION } from './jornada.dominio';

/**
 * Todo con reloj de México (UTC-6): 13:40 UTC son las 07:40 del colegio.
 * Las fechas de los rangos son del calendario ESCOLAR, no del de Greenwich.
 */
function prismaMock(over: Record<string, unknown> = {}) {
  return {
    tenant: { findUnique: jest.fn().mockResolvedValue({ id: 't1' }) },
    jornadaEscolar: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
    },
    asistenciaMarcaje: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve({ count: where.id?.in?.length ?? 0 }),
      ),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    ...over,
  };
}

const svc = (prisma: ReturnType<typeof prismaMock>) =>
  new JornadaService(prisma as never);

const alumno = (extra: Record<string, unknown> = {}) => ({
  activo: true,
  nivel: 'PRIMARIA',
  credencialAlterna: false,
  ...extra,
});

describe('JornadaService.leer', () => {
  it('devuelve siempre todos los niveles, aunque la tabla esté vacía', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).leer('t1');

    expect(r.niveles.map((n) => n.nivel)).toEqual([
      'PREESCOLAR',
      'PRIMARIA',
      'SECUNDARIA',
      'PREPARATORIA',
      'UNIVERSIDAD',
    ]);
    expect(r.zona).toBe('America/Mexico_City');
  });

  it('lo no configurado sale con las horas de fábrica y se dice', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).leer('t1');
    const primaria = r.niveles.find((n) => n.nivel === 'PRIMARIA')!;

    expect(primaria.configurada).toBe(false);
    expect(primaria.entradaHasta).toBe(JORNADA_POR_OMISION.PRIMARIA.entradaHasta);
    expect(primaria.antiPassbackMin).toBe(0);
  });

  it('lo que la escuela sí configuró gana, y se marca como configurado', async () => {
    const prisma = prismaMock({
      jornadaEscolar: {
        findMany: jest.fn().mockResolvedValue([
          {
            nivel: 'PRIMARIA',
            entradaDesde: '07:00',
            entradaHasta: '07:20',
            antiPassbackMin: 15,
            actualizadoEn: new Date('2026-09-01T12:00:00.000Z'),
          },
        ]),
        upsert: jest.fn(),
      },
    });
    const primaria = (await svc(prisma).leer('t1')).niveles.find(
      (n) => n.nivel === 'PRIMARIA',
    )!;

    expect(primaria).toMatchObject({
      entradaHasta: '07:20',
      antiPassbackMin: 15,
      configurada: true,
    });
  });

  it('no vuelve a consultar la base en cada paso del torniquete', async () => {
    const prisma = prismaMock();
    const s = svc(prisma);
    await s.paraNivel('t1', 'PRIMARIA');
    await s.paraNivel('t1', 'SECUNDARIA');
    await s.leer('t1');
    expect(prisma.jornadaEscolar.findMany).toHaveBeenCalledTimes(1);
  });
});

describe('JornadaService.actualizar', () => {
  it('guarda y devuelve la jornada nueva', async () => {
    const prisma = prismaMock();
    const s = svc(prisma);
    prisma.jornadaEscolar.upsert.mockImplementation(() => {
      // Tras escribir, la relectura tiene que ver la fila nueva.
      prisma.jornadaEscolar.findMany.mockResolvedValue([
        {
          nivel: 'PRIMARIA',
          entradaDesde: '07:30',
          entradaHasta: '07:45',
          antiPassbackMin: 0,
          actualizadoEn: new Date(),
        },
      ]);
      return Promise.resolve({});
    });

    const r = await s.actualizar('t1', 'PRIMARIA', { entradaHasta: '07:45' });

    expect(prisma.jornadaEscolar.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId_nivel: { tenantId: 't1', nivel: 'PRIMARIA' } },
      }),
    );
    expect(r.entradaHasta).toBe('07:45');
    expect(r.configurada).toBe(true);
  });

  it('cambiar la hora se ve en el mismo proceso, sin esperar a la caché', async () => {
    const prisma = prismaMock();
    const s = svc(prisma);
    await s.paraNivel('t1', 'PRIMARIA');
    prisma.jornadaEscolar.upsert.mockImplementation(() => {
      prisma.jornadaEscolar.findMany.mockResolvedValue([
        {
          nivel: 'PRIMARIA',
          entradaDesde: '07:30',
          entradaHasta: '09:00',
          antiPassbackMin: 0,
          actualizadoEn: new Date(),
        },
      ]);
      return Promise.resolve({});
    });

    await s.actualizar('t1', 'PRIMARIA', { entradaHasta: '09:00' });
    expect((await s.paraNivel('t1', 'PRIMARIA')).entradaHasta).toBe('09:00');
  });

  it('rechaza una ventana invertida: convertiría al plantel entero en retardo', async () => {
    await expect(
      svc(prismaMock()).actualizar('t1', 'PRIMARIA', {
        entradaDesde: '08:00',
        entradaHasta: '07:00',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una hora mal escrita', async () => {
    await expect(
      svc(prismaMock()).actualizar('t1', 'PRIMARIA', { entradaHasta: '8:00' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un anti-passback negativo', async () => {
    await expect(
      svc(prismaMock()).actualizar('t1', 'PRIMARIA', { antiPassbackMin: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('404 si el plantel no existe', async () => {
    const prisma = prismaMock({ tenant: { findUnique: jest.fn().mockResolvedValue(null) } });
    await expect(
      svc(prisma).actualizar('fantasma', 'PRIMARIA', { entradaHasta: '08:00' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('JornadaService.reclasificar', () => {
  const marcaje = (extra: Record<string, unknown> = {}) => ({
    id: 'm1',
    alumnoId: 'al1',
    ocurrioEn: new Date('2026-09-03T13:40:00.000Z'), // 07:40 local
    sentido: 'ENTRADA',
    exitoso: true,
    clasificacion: null,
    alumno: alumno(),
    ...extra,
  });

  it('por omisión solo toca lo que nunca se clasificó', async () => {
    const prisma = prismaMock();
    await svc(prisma).reclasificar('t1', { desde: '2026-09-01', hasta: '2026-09-03' });

    expect(prisma.asistenciaMarcaje.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 't1', clasificacion: null }),
      }),
    );
  });

  it('pisar veredictos ya emitidos hay que pedirlo', async () => {
    const prisma = prismaMock();
    await svc(prisma).reclasificar('t1', {
      desde: '2026-09-01',
      hasta: '2026-09-03',
      soloSinClasificar: false,
    });

    const where = prisma.asistenciaMarcaje.findMany.mock.calls[0][0].where;
    expect(where).not.toHaveProperty('clasificacion');
  });

  it('clasifica puntual y retardo con la jornada del nivel', async () => {
    const prisma = prismaMock();
    prisma.jornadaEscolar.findMany.mockResolvedValue([
      {
        nivel: 'PRIMARIA',
        entradaDesde: '07:30',
        entradaHasta: '08:00',
        antiPassbackMin: 0,
        actualizadoEn: new Date(),
      },
    ]);
    prisma.asistenciaMarcaje.findMany.mockResolvedValue([
      marcaje({ id: 'puntual' }),
      marcaje({ id: 'tarde', ocurrioEn: new Date('2026-09-03T14:30:00.000Z') }),
      marcaje({
        id: 'salida',
        sentido: 'SALIDA',
        ocurrioEn: new Date('2026-09-03T21:00:00.000Z'),
      }),
    ]);

    const r = await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
    });

    expect(r.evaluados).toBe(3);
    expect(r.cambiados).toEqual({ ENTRADA: 1, RETARDO: 1, SALIDA: 1 });
    const ids = prisma.asistenciaMarcaje.updateMany.mock.calls.flatMap(
      (c: [{ where: { id: { in: string[] } }; data: { clasificacion: string } }]) =>
        c[0].where.id.in.map((id) => `${id}:${c[0].data.clasificacion}`),
    );
    expect(ids).toEqual(
      expect.arrayContaining(['puntual:ENTRADA', 'tarde:RETARDO', 'salida:SALIDA']),
    );
  });

  it('el que ya tenía el mismo veredicto no se vuelve a escribir', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.findMany.mockResolvedValue([
      marcaje({ clasificacion: 'ENTRADA' }),
    ]);

    const r = await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
      soloSinClasificar: false,
    });

    expect(r.sinCambio).toBe(1);
    expect(prisma.asistenciaMarcaje.updateMany).not.toHaveBeenCalled();
  });

  it('avisa cuando se llenó el tope: queda pasado por reclasificar', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.findMany.mockResolvedValue([marcaje(), marcaje({ id: 'm2' })]);

    const r = await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
      limite: 2,
    });

    expect(r.truncado).toBe(true);
  });

  it('la ventana se calcula en el calendario del colegio, no en UTC', async () => {
    const prisma = prismaMock();
    await svc(prisma).reclasificar('t1', { desde: '2026-09-03', hasta: '2026-09-03' });

    const { gte, lt } = prisma.asistenciaMarcaje.findMany.mock.calls[0][0].where.ocurrioEn;
    // 00:00 del 3 en México son las 06:00 UTC; el fin, las 06:00 del día 4.
    expect((gte as Date).toISOString()).toBe('2026-09-03T06:00:00.000Z');
    expect((lt as Date).toISOString()).toBe('2026-09-04T06:00:00.000Z');
  });

  it('rechaza un rango al revés', async () => {
    await expect(
      svc(prismaMock()).reclasificar('t1', { desde: '2026-09-05', hasta: '2026-09-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una fecha que no es una fecha', async () => {
    await expect(
      svc(prismaMock()).reclasificar('t1', { desde: 'ayer', hasta: '2026-09-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no clasifica al alumno dado de baja como presente', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.findMany.mockResolvedValue([
      marcaje({ alumno: alumno({ activo: false }) }),
    ]);

    const r = await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
    });
    expect(r.cambiados).toEqual({ NINGUNA: 1 });
  });

  it('pero su salida sigue siendo SALIDA (ADR-0010)', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.findMany.mockResolvedValue([
      marcaje({ sentido: 'SALIDA', alumno: alumno({ activo: false }) }),
    ]);

    const r = await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
    });
    expect(r.cambiados).toEqual({ SALIDA: 1 });
  });
});

describe('JornadaService.limpiar', () => {
  it('devuelve el rango a «sin clasificar»: es el deshacer', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.updateMany.mockResolvedValue({ count: 7 });

    const r = await svc(prisma).limpiar('t1', {
      desde: '2026-09-01',
      hasta: '2026-09-03',
    });

    expect(r.limpiados).toBe(7);
    expect(prisma.asistenciaMarcaje.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { clasificacion: null } }),
    );
  });
});

describe('JornadaService.resumenDelDia', () => {
  it('separa lo que nunca pasó por el motor de lo que sí', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.groupBy.mockResolvedValue([
      { clasificacion: 'ENTRADA', origen: 'TORNIQUETE', _count: { _all: 120 } },
      { clasificacion: 'RETARDO', origen: 'TORNIQUETE', _count: { _all: 26 } },
      { clasificacion: null, origen: 'TORNIQUETE', _count: { _all: 900 } },
    ]);

    const r = await svc(prisma).resumenDelDia('t1', '2026-09-03');

    expect(r).toMatchObject({
      fecha: '2026-09-03',
      entradas: 120,
      retardos: 26,
      salidas: 0,
      sinClasificar: 900,
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   T1-DOCENTE — la puntualidad solo se mide con lo que vio la máquina

   Desde que existe el pase de lista a mano (`asistencia-manual.service.ts`)
   hay filas en `AsistenciaMarcaje` cuya `ocurrioEn` NO es una observación sino
   una convención: la tecleó una persona, muchas veces al final de la jornada.

   Sumarlas a un informe de puntualidad lo hace mentir, y mentir HACIA ARRIBA
   justo los días en que el lector falló — que son los días en que alguien va a
   mirarlo. Estas pruebas fijan las dos mitades de la regla: no se cuentan, y
   no se descartan en silencio.
   ══════════════════════════════════════════════════════════════════════════ */

describe('T1-DOCENTE · un marcaje MANUAL no cuenta como puntualidad', () => {
  it('reclasificar solo mira los pasos del torniquete', async () => {
    const prisma = prismaMock();
    await svc(prisma).reclasificar('t1', { desde: '2026-09-03', hasta: '2026-09-03' });

    expect(prisma.asistenciaMarcaje.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ origen: 'TORNIQUETE' }),
      }),
    );
  });

  it('…también cuando se piden pisar los veredictos ya emitidos', async () => {
    const prisma = prismaMock();
    await svc(prisma).reclasificar('t1', {
      desde: '2026-09-03',
      hasta: '2026-09-03',
      soloSinClasificar: false,
    });

    const where = prisma.asistenciaMarcaje.findMany.mock.calls[0][0].where;
    expect(where.origen).toBe('TORNIQUETE');
  });

  it('reclasificar dice cuántos dejó fuera y de qué origen', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.groupBy.mockResolvedValue([
      { origen: 'MANUAL', _count: { _all: 18 } },
      { origen: 'IMPORTADO', _count: { _all: 4 } },
    ]);

    const r = await svc(prisma).reclasificar('t1', { desde: '2026-09-03', hasta: '2026-09-03' });

    expect(r.sinTocarPorOrigen).toEqual({ MANUAL: 18, IMPORTADO: 4 });
  });

  it('un día normal no tiene nada fuera, y eso también se dice', async () => {
    const prisma = prismaMock();
    const r = await svc(prisma).reclasificar('t1', { desde: '2026-09-03', hasta: '2026-09-03' });
    expect(r.sinTocarPorOrigen).toEqual({});
  });

  it('el resumen del día no suma los manuales a las entradas puntuales', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.groupBy.mockResolvedValue([
      { clasificacion: 'ENTRADA', origen: 'TORNIQUETE', _count: { _all: 30 } },
      { clasificacion: 'RETARDO', origen: 'TORNIQUETE', _count: { _all: 2 } },
      // El día que murió el lector: 20 niños marcados a mano. Antes de este
      // arreglo, una reclasificación los habría sellado como ENTRADA y el
      // informe habría dicho «50 puntuales» de un día sin torniquete.
      { clasificacion: null, origen: 'MANUAL', _count: { _all: 20 } },
    ]);

    const r = await svc(prisma).resumenDelDia('t1', '2026-09-03');

    expect(r.entradas).toBe(30);
    expect(r.retardos).toBe(2);
    expect(r.sinClasificar).toBe(0);
    expect(r.fueraDePuntualidad.total).toBe(20);
    expect(r.fueraDePuntualidad.porOrigen).toEqual({ MANUAL: 20 });
  });

  it('ni siquiera si alguien le estampó un veredicto a un manual', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.groupBy.mockResolvedValue([
      { clasificacion: 'ENTRADA', origen: 'TORNIQUETE', _count: { _all: 10 } },
      { clasificacion: 'ENTRADA', origen: 'MANUAL', _count: { _all: 7 } },
    ]);

    const r = await svc(prisma).resumenDelDia('t1', '2026-09-03');

    expect(r.entradas).toBe(10);
    expect(r.fueraDePuntualidad.total).toBe(7);
  });

  it('con el torniquete sano, «fuera de puntualidad» es cero y no estorba', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.groupBy.mockResolvedValue([
      { clasificacion: 'ENTRADA', origen: 'TORNIQUETE', _count: { _all: 180 } },
    ]);

    const r = await svc(prisma).resumenDelDia('t1', '2026-09-03');

    expect(r.entradas).toBe(180);
    expect(r.fueraDePuntualidad).toMatchObject({ total: 0, porOrigen: {} });
  });
});
