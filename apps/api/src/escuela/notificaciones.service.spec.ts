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
          if (where.estado && f.estado !== where.estado) return false;
          return true;
        }) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const fila = filas.find((f) => f.id === where.id);
        if (!fila) throw new Error('not found');
        Object.assign(fila, data);
        return fila;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: any; data: Record<string, unknown> }) => {
        const t = filas.filter((f) => f.claveUnica === where.claveUnica && where.estado.in.includes(f.estado));
        t.forEach((f) => Object.assign(f, data));
        return { count: t.length };
      }),
      groupBy: jest.fn(),
    },
    tutor: { findMany: jest.fn(async () => [{ id: 'tu1', telefono: '1' }, { id: 'tu2', telefono: null }]) },
  };
}

const ADMIN = { id: 'u-admin', rol: 'ADMIN', tenantId: 't1' } as never;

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

  describe('A-01: cada aviso académico abre su registro exacto', () => {
    /** Filas ya en la cola, con la llave que les pone el productor. */
    function conAvisos(claves: Array<[string, string | null, string]>) {
      const prisma = prismaMock();
      for (const [id, claveUnica, tipo] of claves) {
        prisma._filas.push({ id, tenantId: 't1', tutorId: 'tu1', tipo, claveUnica, estado: 'ENVIADO' });
      }
      const extra = prisma as unknown as Record<string, unknown>;
      extra.tarea = { findMany: jest.fn(async () => [{ id: 'ta1', cursoId: 'cu1' }]) };
      extra.comentarioPrivado = {
        findMany: jest.fn(async () => [{ id: 'co1', tareaId: 'ta2', tarea: { cursoId: 'cu2' } }]),
      };
      extra.entrega = {
        findMany: jest.fn(async () => [
          { id: 'en1', alumnoId: 'al1', tareaId: 'ta3', tarea: { cursoId: 'cu3' } },
        ]),
      };
      extra.boleta = { findMany: jest.fn(async () => [{ id: 'bo1', alumnoId: 'al2' }]) };
      return { prisma, extra };
    }

    it('cada tipo trae el registro exacto: tarea, mensaje, calificación y boleta', async () => {
      const { prisma } = conAvisos([
        ['n1', 'tarea:ta1:tu1', 'TAREA'],
        ['n2', 'mensaje-privado:co1:tu1', 'TAREA'],
        ['n3', 'calificacion:en1:1796000000000:tu1', 'CALIFICACION'],
        ['n4', 'boleta:bo1:tu1', 'BOLETA'],
      ]);
      const svc = new NotificacionesService(prisma as never);

      const lista = await svc.listarDeTutor('t1', 'tu1');
      const destino = (id: string) => lista.find((n) => n.id === id)?.destino;

      expect(destino('n1')).toEqual({ tipo: 'TAREA', cursoId: 'cu1', tareaId: 'ta1', mensaje: false });
      expect(destino('n2')).toEqual({ tipo: 'TAREA', cursoId: 'cu2', tareaId: 'ta2', mensaje: true });
      expect(destino('n3')).toEqual({
        tipo: 'CALIFICACION',
        alumnoId: 'al1',
        cursoId: 'cu3',
        tareaId: 'ta3',
      });
      expect(destino('n4')).toEqual({ tipo: 'BOLETA', boletaId: 'bo1', alumnoId: 'al2' });
    });

    it('las consultas van acotadas al plantel y son una por tipo, no una por aviso', async () => {
      const { prisma, extra } = conAvisos([
        ['n1', 'tarea:ta1:tu1', 'TAREA'],
        ['n5', 'tarea:ta9:tu1', 'TAREA'],
        ['n4', 'boleta:bo1:tu1', 'BOLETA'],
      ]);
      const svc = new NotificacionesService(prisma as never);
      await svc.listarDeTutor('t1', 'tu1');

      const tarea = extra.tarea as { findMany: jest.Mock };
      expect(tarea.findMany).toHaveBeenCalledTimes(1);
      expect(tarea.findMany.mock.calls[0][0].where).toEqual({
        id: { in: ['ta1', 'ta9'] },
        curso: { tenantId: 't1' },
      });
      expect((extra.boleta as { findMany: jest.Mock }).findMany.mock.calls[0][0].where.tenantId).toBe('t1');
      // Sin avisos de esos tipos no se consulta nada.
      expect((extra.entrega as { findMany: jest.Mock }).findMany).not.toHaveBeenCalled();
      expect((extra.comentarioPrivado as { findMany: jest.Mock }).findMany).not.toHaveBeenCalled();
    });

    it('un aviso de conducta o de entrada no lleva destino y no cuesta ninguna consulta', async () => {
      const prisma = prismaMock();
      prisma._filas.push(
        { id: 'c1', tenantId: 't1', tutorId: 'tu1', tipo: 'CONDUCTA', claveUnica: 'conducta:i1:tu1', estado: 'ENVIADO' },
        { id: 'e1', tenantId: 't1', tutorId: 'tu1', tipo: 'ENTRADA', claveUnica: null, estado: 'ENVIADO' },
      );
      const svc = new NotificacionesService(prisma as never);

      const lista = await svc.listarDeTutor('t1', 'tu1');

      expect(lista.map((n) => n.destino)).toEqual([null, null]);
    });

    it('si el registro ya no existe, el aviso sale sin destino en vez de con uno roto', async () => {
      const { prisma, extra } = conAvisos([['n1', 'tarea:ta1:tu1', 'TAREA']]);
      (extra.tarea as { findMany: jest.Mock }).findMany.mockResolvedValue([]);
      const svc = new NotificacionesService(prisma as never);

      const lista = await svc.listarDeTutor('t1', 'tu1');

      expect(lista[0].destino).toBeNull();
    });

    it('si la consulta falla la lista sale igual: ningún aviso se pierde', async () => {
      const { prisma, extra } = conAvisos([['n1', 'tarea:ta1:tu1', 'TAREA']]);
      (extra.tarea as { findMany: jest.Mock }).findMany.mockRejectedValue(new Error('base caída'));
      const svc = new NotificacionesService(prisma as never);

      const lista = await svc.listarDeTutor('t1', 'tu1');

      expect(lista).toHaveLength(1);
      expect(lista[0].destino).toBeNull();
    });
  });

  it('el aviso de acceso es idempotente por tutor, sentido y minuto', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const relaciones = [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: '55' } }];
    const cuando = new Date('2026-09-07T13:45:10.000Z');
    svc.ahora = () => cuando;

    await svc.avisarAcceso({
      tenantId: 't1',
      nombreAlumno: 'Ana',
      alumnoId: 'al1',
      ocurrioEn: cuando,
      sentido: 'ENTRADA',
      relaciones,
    });
    // Segundo paso por el torniquete, 20 segundos después: mismo minuto.
    await svc.avisarAcceso({
      tenantId: 't1',
      nombreAlumno: 'Ana',
      alumnoId: 'al1',
      ocurrioEn: new Date('2026-09-07T13:45:30.000Z'),
      sentido: 'ENTRADA',
      relaciones,
    });

    expect(prisma._filas).toHaveLength(1);
    expect(prisma._filas[0].claveUnica).toBe('acceso:tu1:al1:ENTRADA:2026-09-07T13:45');
    expect(prisma._filas[0]).toMatchObject({
      alumnoId: 'al1',
      cuerpo: 'Ana ya está en la escuela. Entró a las 07:45.',
    });
  });

  describe('avisarAcceso', () => {
    const cuando = new Date('2026-09-07T13:45:10.000Z');
    const paso = (extra: Record<string, unknown> = {}) => ({
      tenantId: 't1',
      alumnoId: 'al1',
      nombreAlumno: 'Ana',
      ocurrioEn: cuando,
      sentido: 'ENTRADA',
      relaciones: [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: '55' } }],
      ...extra,
    });
    const armar = (ahora = cuando) => {
      const prisma = prismaMock();
      const svc = new NotificacionesService(prisma as never);
      svc.ahora = () => ahora;
      return { prisma, svc };
    };

    it('dos hermanos que entran en el mismo minuto: un aviso por cada uno', async () => {
      const { prisma, svc } = armar();
      await svc.avisarAcceso(paso());
      await svc.avisarAcceso(paso({ alumnoId: 'al2', nombreAlumno: 'Luis' }));
      expect(prisma._filas.map((f) => f.alumnoId)).toEqual(['al1', 'al2']);
    });

    it('puerta sin sentido configurado: no afirma que entró ni que salió', async () => {
      const { prisma, svc } = armar();
      await svc.avisarAcceso(paso({ sentido: 'DESCONOCIDO' }));
      expect(prisma._filas[0].cuerpo).toBe('Ana pasó por la puerta de la escuela a las 07:45.');
    });

    it('un paso de hace horas (lecturas atrasadas) no se avisa...', async () => {
      const { prisma, svc } = armar(new Date(cuando.getTime() + 3 * 3_600_000));
      await svc.avisarAcceso(paso());
      expect(prisma._filas).toHaveLength(0);
    });

    it('...salvo a la familia a la que ya se le dijo «no llegó»', async () => {
      const { prisma, svc } = armar(new Date(cuando.getTime() + 3 * 3_600_000));
      prisma._filas.push({ id: 'x', tenantId: 't1', claveUnica: 'inasistencia:al1:2026-09-07', estado: 'ENVIADO' });
      await svc.avisarAcceso(paso());
      expect(prisma._filas).toHaveLength(2);
    });

    it('descartarNoLlego quita el pendiente de ese niño y ese día; lo enviado se queda', async () => {
      const { prisma, svc } = armar();
      prisma._filas.push(
        { id: 'a', claveUnica: 'inasistencia:al1:2026-09-07', estado: 'PENDIENTE' },
        { id: 'b', claveUnica: 'inasistencia:al2:2026-09-07', estado: 'PENDIENTE' },
      );
      await svc.descartarNoLlego('t1', 'al1', cuando);
      expect(prisma._filas.map((f) => f.estado)).toEqual(['DESCARTADO', 'PENDIENTE']);
    });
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
    const out = await svc.reintentarFallido('t1', 'n-fail', ADMIN);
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
    await expect(svc.reintentarFallido('t1', 'n-ok', ADMIN)).rejects.toThrow(/enviadaEn/i);
  });

  describe('la cola se recorta a lo que dirige quien mira', () => {
    const director = { id: 'u-dir', rol: 'DIRECTOR', tenantId: 't1' } as never;
    const armar = (asignaciones: object[]) => {
      const groupBy = jest.fn(async () => []);
      const findMany = jest.fn(async () => []);
      const findFirst = jest.fn(async () => null);
      const prisma = {
        notificacion: { groupBy, findMany, findFirst },
        asignacionDeAlcance: { findMany: jest.fn(async () => asignaciones) },
      };
      return { svc: new NotificacionesService(prisma as never), groupBy, findMany, findFirst };
    };
    const PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];
    const alumno = { OR: [{ nivel: { in: ['PRIMARIA'] } }] };
    const recorte = {
      OR: [
        { alumno: { is: alumno } },
        { alumnoDestino: { is: alumno } },
        { alumnoId: null, tutor: { is: { relaciones: { some: { alumno: { is: alumno } } } } } },
      ],
    };

    it('dirección de primaria: conteos y problemas solo de primaria', async () => {
      const { svc, groupBy, findMany } = armar(PRIMARIA);
      await svc.resumenDeCola('t1', director);
      expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: 't1', ...recorte } }));
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining(recorte) }));
    });

    it('dirección de primaria no reintenta el aviso de otro nivel', async () => {
      const { svc, findFirst } = armar(PRIMARIA);
      await expect(svc.reintentarFallido('t1', 'n-ajeno', director)).rejects.toThrow(/no encontrado/i);
      expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'n-ajeno', tenantId: 't1', ...recorte } }));
    });

    it('administración ve la cola completa', async () => {
      const { svc, groupBy } = armar([]);
      await svc.resumenDeCola('t1', ADMIN);
      expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: 't1' } }));
    });
  });
});
