import { EventosRetencionService, type RelojRetencion, aCsv, cicloDe, RETENCION_DIAS_POR_OMISION } from './eventos-retencion.service';

/**
 * Retención de eventos (auditoría 04-12-2026): 5 años por omisión y nada se
 * borra sin haberse exportado antes a CSV cifrado, por plantel y ciclo.
 */
const CICLOS = [
  { nombre: '2019-2020', inicia: new Date('2019-08-15'), termina: new Date('2020-07-15') },
  { nombre: '2020-2021', inicia: new Date('2020-08-15'), termina: new Date('2021-07-15') },
];

function prismaMock(opts: { marcajes?: unknown[]; eventos?: unknown[] } = {}) {
  return {
    tenant: { findMany: jest.fn().mockResolvedValue([{ id: 't1' }]) },
    cicloEscolar: { findMany: jest.fn().mockResolvedValue(CICLOS) },
    asistenciaMarcaje: {
      findMany: jest.fn().mockResolvedValue(opts.marcajes ?? []),
      deleteMany: jest.fn().mockImplementation(({ where }) => Promise.resolve({ count: where.id.in.length })),
    },
    eventoAcceso: {
      findMany: jest.fn().mockResolvedValue(opts.eventos ?? []),
      deleteMany: jest.fn().mockImplementation(({ where }) => Promise.resolve({ count: where.id.in.length })),
    },
  };
}

function configMock(dias?: number) {
  return { get: jest.fn((k: string, def: unknown) => (k === 'EVENTOS_RETENCION_DIAS' && dias !== undefined ? dias : def)) };
}

const reloj = (iso: string): RelojRetencion => ({ ahora: () => new Date(iso) });

function armar(opts: { dias?: number; marcajes?: unknown[]; eventos?: unknown[]; subidaFalla?: boolean } = {}) {
  const prisma = prismaMock(opts);
  const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
  const almacen = {
    guardarCifrado: jest.fn(() => (opts.subidaFalla ? Promise.reject(new Error('MinIO caído')) : Promise.resolve())),
  };
  const svc = new EventosRetencionService(prisma as never, configMock(opts.dias) as never, bitacora as never, almacen as never);
  svc.reloj = reloj('2026-09-03T04:00:00.000Z');
  return { prisma, bitacora, almacen, svc };
}

const marcaje = (id: string, iso: string) => ({ id, alumnoId: 'a1', eventoAccesoId: null, ocurrioEn: new Date(iso), sentido: 'ENTRADA', exitoso: true, clasificacion: null });
const evento = (id: string, iso: string) => ({ id, hctEventId: `h-${id}`, ocurrioEn: new Date(iso), tipo: 1, exitoso: true, personaId: 'p1', personaNombre: 'Ana, «la de 3°»', puertaId: null, puertaNombre: null });

describe('EventosRetencionService', () => {
  it('por omisión guarda cinco años', async () => {
    expect(RETENCION_DIAS_POR_OMISION).toBe(1825);
    const { svc } = armar();
    const r = await svc.purgar();
    // 2026-09-03 − 1825 días = 2021-09-04
    expect(r?.corteEn).toBe('2021-09-04T04:00:00.000Z');
  });

  it('con EVENTOS_RETENCION_DIAS=0 no toca nada', async () => {
    const { svc, prisma, bitacora } = armar({ dias: 0 });
    await expect(svc.purgar()).resolves.toBeNull();
    expect(prisma.asistenciaMarcaje.deleteMany).not.toHaveBeenCalled();
    expect(prisma.eventoAcceso.deleteMany).not.toHaveBeenCalled();
    expect(bitacora.registrar).not.toHaveBeenCalled();
  });

  it('exporta por ciclo y borra exactamente lo exportado', async () => {
    const { svc, prisma, almacen, bitacora } = armar({
      marcajes: [marcaje('m1', '2019-09-01'), marcaje('m2', '2020-09-01')],
      eventos: [evento('e1', '2019-09-01')],
    });
    const r = await svc.purgar();
    expect(r).toMatchObject({ asistenciasBorradas: 2, eventosBorrados: 1, archivos: 3, plantelesOmitidos: 0 });
    const llaves = almacen.guardarCifrado.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(llaves.some((k) => k.startsWith('retencion/t1/2019-2020/asistencia-'))).toBe(true);
    expect(llaves.some((k) => k.startsWith('retencion/t1/2020-2021/asistencia-'))).toBe(true);
    expect(llaves.some((k) => k.startsWith('retencion/t1/2019-2020/eventos-'))).toBe(true);
    expect(prisma.asistenciaMarcaje.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['m1', 'm2'] } } });
    expect(prisma.eventoAcceso.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['e1'] } } });
    expect(bitacora.registrar).toHaveBeenCalledWith(expect.objectContaining({ accion: 'eventos.purga', exito: true }));
  });

  it('los eventos se buscan solo del plantel (por persona o por puerta)', async () => {
    const { svc, prisma } = armar();
    await svc.purgar();
    expect(prisma.eventoAcceso.findMany.mock.calls[0][0].where.OR).toEqual([
      { persona: { tenantId: 't1' } },
      { puerta: { sitio: { tenantId: 't1' } } },
    ]);
  });

  it('si la subida falla, ese plantel no se borra y queda en la bitácora', async () => {
    const { svc, prisma, bitacora } = armar({ marcajes: [marcaje('m1', '2019-09-01')], subidaFalla: true });
    const r = await svc.purgar();
    expect(r).toMatchObject({ asistenciasBorradas: 0, plantelesOmitidos: 1 });
    expect(prisma.asistenciaMarcaje.deleteMany).not.toHaveBeenCalled();
    expect(prisma.eventoAcceso.deleteMany).not.toHaveBeenCalled();
    expect(bitacora.registrar).toHaveBeenCalledWith(expect.objectContaining({ exito: false }));
  });

  it('el CSV entrecomilla comas y comillas', () => {
    expect(aCsv(['a', 'b'], [['Ana, «x»', 'di "hola"']])).toBe('a,b\r\n"Ana, «x»","di ""hola"""\r\n');
  });

  it('una fecha fuera de todo ciclo va a «sin-ciclo»', () => {
    expect(cicloDe(new Date('2020-08-01'), CICLOS)).toBe('sin-ciclo');
    expect(cicloDe(new Date('2020-01-10'), CICLOS)).toBe('2019-2020');
  });
});
