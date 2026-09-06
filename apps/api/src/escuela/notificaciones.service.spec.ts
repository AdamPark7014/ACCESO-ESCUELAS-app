import { NotificacionesService, tutoresDestino } from './notificaciones.service';

/**
 * Prisma falso con un índice único `(tenantId, claveUnica)` de verdad: es lo
 * que hace que la idempotencia se pueda probar sin base de datos.
 */
function prismaMock() {
  const filas: Record<string, unknown>[] = [];
  let n = 0;
  return {
    _filas: filas,
    notificacion: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (
          data.claveUnica &&
          filas.some(
            (f) => f.tenantId === data.tenantId && f.claveUnica === data.claveUnica,
          )
        ) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const fila = { id: `n${++n}`, ...data };
        filas.push(fila);
        return fila;
      }),
      findMany: jest.fn(async () => filas),
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        filas.find((f) => {
          if (where.tenantId && f.tenantId !== where.tenantId) return false;
          if (where.id && f.id !== where.id) return false;
          if (where.claveUnica && f.claveUnica !== where.claveUnica) return false;
          return true;
        }),
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const fila = filas.find((f) => f.id === where.id);
        if (!fila) throw new Error('not found');
        Object.assign(fila, data);
        return fila;
      }),
      groupBy: jest.fn(),
    },
    tutor: { findMany: jest.fn(async () => [{ id: 'tu1', telefono: '1' }, { id: 'tu2', telefono: null }]) },
  };
}

describe('NotificacionesService', () => {
  it('encola PENDIENTE y elegible ya: no manda nada en la llamada', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);

    const aviso = (await svc.crear({
      tenantId: 't1',
      tutorId: 'tu1',
      telefono: '5215550000000',
      tipo: 'ENTRADA',
      titulo: 'Entrada al plantel',
      cuerpo: 'Tu hijo/a Ana registró un acceso a las 07:15.',
    })) as Record<string, unknown>;

    expect(prisma.notificacion.create).toHaveBeenCalledTimes(1);
    expect(aviso.estado).toBe('PENDIENTE');
    expect(aviso.intentos).toBe(0);
    expect(aviso.enviadaEn).toBeUndefined();
    expect(aviso.proximoIntentoEn).toBeInstanceOf(Date);
    // Un aviso deja UNA fila, no una INAPP y otra WHATSAPP como antes.
    expect(prisma._filas).toHaveLength(1);
  });

  it('redacta CURP y photoData antes de persistir', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);

    await svc.crear({
      tenantId: 't1',
      tutorId: 'tu1',
      tipo: 'ENTRADA',
      titulo: 'x',
      cuerpo: 'CURP GOPA850101HDFRRN09 photoData=AAA',
    });

    const data = prisma.notificacion.create.mock.calls[0][0].data as { cuerpo: string };
    expect(data.cuerpo).not.toMatch(/GOPA850101HDFRRN09/);
    expect(data.cuerpo).not.toMatch(/AAA/);
    expect(data.cuerpo).toContain('[redactado]');
  });

  it('la misma claveUnica NO encola dos veces: devuelve la fila que ya estaba', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const base = {
      tenantId: 't1',
      tutorId: 'tu1',
      tipo: 'INASISTENCIA' as const,
      titulo: 'No registró entrada',
      cuerpo: 'Ana no registró entrada hoy.',
      claveUnica: 'inasistencia:al1:2026-09-07',
    };

    const primero = await svc.encolar(base);
    const segundo = await svc.encolar(base);

    expect(primero.duplicado).toBe(false);
    expect(segundo.duplicado).toBe(true);
    expect(segundo.aviso).toEqual(primero.aviso);
    expect(prisma._filas).toHaveLength(1);
  });

  it('la misma clave en OTRO plantel sí encola: el índice es por inquilino', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const base = {
      tutorId: 'tu1',
      tipo: 'INASISTENCIA' as const,
      titulo: 't',
      cuerpo: 'c',
      claveUnica: 'inasistencia:al1:2026-09-07',
    };
    await svc.encolar({ ...base, tenantId: 't1' });
    const otro = await svc.encolar({ ...base, tenantId: 't2' });
    expect(otro.duplicado).toBe(false);
    expect(prisma._filas).toHaveLength(2);
  });

  it('sin claveUnica no hay idempotencia y se encolan las dos', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const base = { tenantId: 't1', tutorId: 'tu1', tipo: 'TAREA' as const, titulo: 't', cuerpo: 'c' };
    await svc.encolar(base);
    await svc.encolar(base);
    expect(prisma._filas).toHaveLength(2);
  });

  it('el portal no enseña los DESCARTADO: son los que se decidió no mandar', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    await svc.listarDeTutor('t1', 'tu1');
    expect(prisma.notificacion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', tutorId: 'tu1', estado: { not: 'DESCARTADO' } },
      }),
    );
  });

  it('el aviso de acceso es idempotente por tutor, sentido y minuto', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const relaciones = [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: '55' } }];
    const cuando = new Date('2026-09-07T13:45:10.000Z');

    await svc.avisarAcceso({
      tenantId: 't1',
      nombreAlumno: 'Ana',
      ocurrioEn: cuando,
      sentido: 'ENTRADA',
      relaciones,
    });
    // Segundo paso por el torniquete, 20 segundos después: mismo minuto.
    await svc.avisarAcceso({
      tenantId: 't1',
      nombreAlumno: 'Ana',
      ocurrioEn: new Date('2026-09-07T13:45:30.000Z'),
      sentido: 'ENTRADA',
      relaciones,
    });

    expect(prisma._filas).toHaveLength(1);
    expect(prisma._filas[0].claveUnica).toBe('acceso:tu1:ENTRADA:2026-09-07T13:45');
  });

  it('sembrar recordatorios dos veces no le manda dos avisos a la misma madre', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);

    expect(await svc.sembrarRecordatoriosOnboarding('t1')).toEqual({
      enviados: 2,
      omitidos: 0,
    });
    expect(await svc.sembrarRecordatoriosOnboarding('t1')).toEqual({
      enviados: 0,
      omitidos: 2,
    });
    expect(prisma._filas).toHaveLength(2);
  });

  it('elige tutores con puedeConsentir; si no hay, avisa a todos', () => {
    const mix = [
      { puedeConsentir: false, tutor: { id: 'a', telefono: null } },
      { puedeConsentir: true, tutor: { id: 'b', telefono: '1' } },
    ];
    expect(tutoresDestino(mix).map((t) => t.id)).toEqual(['b']);
    const ninguno = [
      { puedeConsentir: false, tutor: { id: 'a', telefono: null } },
      { puedeConsentir: false, tutor: { id: 'c', telefono: null } },
    ];
    expect(tutoresDestino(ninguno).map((t) => t.id)).toEqual(['a', 'c']);
  });

  it('reintentarFallido vuelve a PENDIENTE un FALLIDO sin enviadaEn', async () => {
    const prisma = prismaMock();
    prisma._filas.push({
      id: 'n-fail',
      tenantId: 't1',
      estado: 'FALLIDO',
      enviadaEn: null,
      intentos: 5,
      error: 'timeout',
    });
    const svc = new NotificacionesService(prisma as never);
    const out = await svc.reintentarFallido('t1', 'n-fail');
    expect(out.estado).toBe('PENDIENTE');
    expect(out.intentos).toBe(0);
    expect(prisma._filas[0].error).toBeNull();
  });

  it('reintentarFallido no toca un aviso ya entregado', async () => {
    const prisma = prismaMock();
    prisma._filas.push({
      id: 'n-ok',
      tenantId: 't1',
      estado: 'ENVIADO',
      enviadaEn: new Date(),
      intentos: 1,
    });
    const svc = new NotificacionesService(prisma as never);
    await expect(svc.reintentarFallido('t1', 'n-ok')).rejects.toThrow(/enviadaEn/i);
  });
});
