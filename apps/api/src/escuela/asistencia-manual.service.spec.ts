import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AsistenciaManualService } from './asistencia-manual.service';

// T1-DOCENTE

/**
 * El reloj de estas pruebas va en UTC porque así lo guarda Postgres, y el
 * calendario escolar en hora de México (UTC-6). 2026-09-07T16:35Z son las
 * 10:35 de la mañana del lunes 7 en el colegio: dentro de la jornada, que es
 * cuando un maestro se da cuenta de que el lector no funciona.
 */
const HOY_1035_LOCAL = new Date('2026-09-07T16:35:00.000Z');

const docente = { id: 'u-doc', email: 'docente@x.mx', rol: 'DOCENTE' as const, tenantId: 't1' };
// Rectoría entra como dirección y ve todo; la dirección con nivel o carrera se prueba en alcance-direccion.spec.ts (05-12-2026, a).
const directora = {
  id: 'u-dir',
  email: 'dir@x.mx',
  rol: 'DIRECTOR' as const,
  rolReal: 'RECTOR' as const,
  tenantId: 't1',
};
const recepcion = { id: 'u-rec', email: 'rec@x.mx', rol: 'RECEPCION' as const, tenantId: 't1' };

function prismaMock(over: Record<string, any> = {}) {
  const creados: any[] = [];
  const prisma: any = {
    alumno: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'al1', activo: true, grupoId: 'g1', persona: { nombre: 'Ana' }, grupo: { id: 'g1', nombre: '3o A' } },
      ]),
    },
    asistenciaMarcaje: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }: any) => {
        creados.push(data);
        return Promise.resolve({ id: `m${creados.length}` });
      }),
    },
    ...over,
  };
  // `$transaction(cb)` en la forma interactiva: el callback recibe el mismo
  // cliente. Es lo que hace Prisma, y así la prueba no inventa un segundo tx.
  prisma.$transaction = jest.fn().mockImplementation((cb: any) => cb(prisma));
  prisma.__creados = creados;
  return prisma;
}

function servicio(prisma: any, grupoIds: string[] = ['g1']) {
  const docentes = {
    grupoIdsQueDa: jest.fn().mockResolvedValue(grupoIds),
    grupoIdsDeAlcance: jest.fn().mockResolvedValue([]),
  };
  const svc = new AsistenciaManualService(prisma as never, docentes as never);
  svc.ahora = () => HOY_1035_LOCAL;
  return { svc, docentes };
}

const cuerpo = (extra: Record<string, unknown> = {}) => ({
  alumnoIds: ['al1'],
  motivo: 'Lector de la puerta principal fuera de servicio',
  ...extra,
});

describe('AsistenciaManualService — la regla que gobierna el archivo', () => {
  it('NUNCA guarda un veredicto de puntualidad: clasificacion va en null', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    await svc.registrar('t1', docente, cuerpo());

    const fila = prisma.__creados[0];
    // `null` no es «puntual»: es «nadie ha juzgado este paso». Poner ENTRADA
    // aquí sería afirmar una hora de llegada que nadie observó.
    expect(fila.clasificacion).toBeNull();
    expect(fila.origen).toBe('MANUAL');
  });

  it('deja autor y motivo en la fila: sin eso es indistinguible de un favor', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    await svc.registrar('t1', docente, cuerpo({ motivo: 'Entró por la puerta de servicio' }));

    expect(prisma.__creados[0]).toMatchObject({
      registradoPorId: 'u-doc',
      motivo: 'Entró por la puerta de servicio',
      eventoAccesoId: null,
      exitoso: true,
      sentido: 'ENTRADA',
    });
  });

  it('no finge un evento de acceso: eventoAccesoId se queda en null', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    await svc.registrar('t1', docente, cuerpo());
    expect(prisma.__creados[0].eventoAccesoId).toBeNull();
  });

  it('avisa en la respuesta de que no cuenta como puntualidad', async () => {
    const { svc } = servicio(prismaMock());
    const r = await svc.registrar('t1', docente, cuerpo());
    expect(r.advertencia).toMatch(/no.*puntualidad/i);
    expect(r.horaEsConvencion).toBe(true);
  });
});

describe('AsistenciaManualService — el motivo', () => {
  it('sin motivo no se escribe nada', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    await expect(
      svc.registrar('t1', docente, { alumnoIds: ['al1'], motivo: '' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('un motivo de dos letras tampoco es un motivo', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, { alumnoIds: ['al1'], motivo: ' x ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AsistenciaManualService — idempotencia', () => {
  it('pulsar dos veces no crea dos marcajes', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    await svc.registrar('t1', docente, cuerpo());
    // La segunda vez la base ya tiene el de la primera.
    prisma.asistenciaMarcaje.findFirst.mockResolvedValue({
      id: 'm1',
      origen: 'MANUAL',
      ocurrioEn: HOY_1035_LOCAL,
    });
    const segunda = await svc.registrar('t1', docente, cuerpo());

    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalledTimes(1);
    expect(segunda.creados).toBe(0);
    expect(segunda.yaTenianPaso).toEqual([
      { alumnoId: 'al1', alumno: 'Ana', origen: 'MANUAL', ocurrioEn: HOY_1035_LOCAL },
    ]);
  });

  it('un paso que el lector descartó no cuenta como «ya tenía paso»', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    await svc.registrar('t1', docente, cuerpo());
    const filtro = prisma.asistenciaMarcaje.findFirst.mock.calls[0][0].where;
    expect(filtro.exitoso).toBe(true);
    expect(filtro.OR).toEqual([{ clasificacion: null }, { clasificacion: { not: 'NINGUNA' } }]);
  });

  it('no duplica a quien el torniquete YA vio, y dice que fue el torniquete', async () => {
    const prisma = prismaMock();
    prisma.asistenciaMarcaje.findFirst.mockResolvedValue({
      id: 'm-torno',
      origen: 'TORNIQUETE',
      ocurrioEn: new Date('2026-09-07T13:42:00.000Z'),
    });
    const { svc } = servicio(prisma);

    const r = await svc.registrar('t1', docente, cuerpo());

    expect(r.creados).toBe(0);
    expect(r.yaTenianPaso[0].origen).toBe('TORNIQUETE');
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('la comprobación y la escritura van en la misma transacción', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    await svc.registrar('t1', docente, cuerpo());
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('la entrada ya registrada no impide marcar la SALIDA del mismo día', async () => {
    const prisma = prismaMock();
    // El findFirst se filtra por sentido, así que con sentido SALIDA no hay previo.
    const { svc } = servicio(prisma);

    await svc.registrar('t1', docente, cuerpo({ sentido: 'SALIDA' }));

    expect(prisma.asistenciaMarcaje.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ sentido: 'SALIDA' }) }),
    );
    expect(prisma.__creados[0].sentido).toBe('SALIDA');
  });

  it('un alumnoId repetido en la petición se marca una sola vez', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    await svc.registrar('t1', docente, cuerpo({ alumnoIds: ['al1', 'al1', 'al1'] }));
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalledTimes(1);
  });
});

describe('AsistenciaManualService — alcance del docente', () => {
  it('un docente solo marca en los grupos que da HOY', async () => {
    const prisma = prismaMock();
    const { svc, docentes } = servicio(prisma, ['g9']); // el alumno está en g1

    await expect(svc.registrar('t1', docente, cuerpo())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    // La vigencia se pregunta donde se pregunta siempre, no comparando contra
    // el campo legado `Curso.docenteUsuarioId`.
    expect(docentes.grupoIdsQueDa).toHaveBeenCalledWith('t1', 'u-doc');
    // Pasar lista: lo que da y su titularidad, nunca la coordinación de un nivel.
    expect(docentes.grupoIdsDeAlcance).toHaveBeenCalledWith('t1', 'u-doc', expect.any(Date), ['TITULAR_GRUPO']);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('falla cerrado para toda la petición: un ajeno y no se escribe ninguno', async () => {
    const prisma = prismaMock({
      alumno: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'al1', activo: true, grupoId: 'g1', persona: { nombre: 'Ana' }, grupo: null },
          { id: 'al2', activo: true, grupoId: 'g7', persona: { nombre: 'Beto' }, grupo: null },
        ]),
      },
    });
    const { svc } = servicio(prisma, ['g1']);

    await expect(
      svc.registrar('t1', docente, cuerpo({ alumnoIds: ['al1', 'al2'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });

  it('un docente sin grupos vigentes hoy no puede marcar a nadie', async () => {
    const { svc } = servicio(prismaMock(), []);
    await expect(svc.registrar('t1', docente, cuerpo())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('dirección no pasa por el filtro de grupos', async () => {
    const prisma = prismaMock();
    const { svc, docentes } = servicio(prisma, []);
    const r = await svc.registrar('t1', directora, cuerpo());
    expect(r.creados).toBe(1);
    expect(docentes.grupoIdsQueDa).not.toHaveBeenCalled();
  });

  it('recepción no pasa lista: no estuvo en el salón', async () => {
    const { svc } = servicio(prismaMock());
    await expect(svc.registrar('t1', recepcion, cuerpo())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('un alumno de otro colegio no existe para este endpoint', async () => {
    const prisma = prismaMock({ alumno: { findMany: jest.fn().mockResolvedValue([]) } });
    const { svc } = servicio(prisma);
    await expect(svc.registrar('t1', directora, cuerpo())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('una baja no se marca presente, y se dice cuál', async () => {
    const prisma = prismaMock({
      alumno: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'al1', activo: false, grupoId: 'g1', persona: { nombre: 'Ana' }, grupo: null },
        ]),
      },
    });
    const { svc } = servicio(prisma);

    const r = await svc.registrar('t1', docente, cuerpo());

    expect(r.creados).toBe(0);
    expect(r.bajasOmitidas).toEqual([{ alumnoId: 'al1', alumno: 'Ana' }]);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
  });
});

describe('AsistenciaManualService — el día y la hora', () => {
  it('sin fecha se pasa lista del día ESCOLAR, no del de Greenwich', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);
    // 2026-09-08T02:00Z son las 20:00 del día 7 en el colegio.
    svc.ahora = () => new Date('2026-09-08T02:00:00.000Z');

    const r = await svc.registrar('t1', docente, cuerpo());

    expect(r.fecha).toBe('2026-09-07');
  });

  it('hoy y dentro de la jornada: la hora guardada es la de la captura', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    const r = await svc.registrar('t1', docente, cuerpo());

    expect(r.ocurrioEn.toISOString()).toBe(HOY_1035_LOCAL.toISOString());
    expect(prisma.__creados[0].ocurrioEn).toEqual(HOY_1035_LOCAL);
  });

  it('en un día pasado la hora es el mediodía escolar, que nadie confunde con una llegada', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    const r = await svc.registrar('t1', docente, cuerpo({ fecha: '2026-09-03' }));

    // 00:00 del 3 en México son las 06:00Z; +12 h, las 18:00Z = 12:00 local.
    expect(r.ocurrioEn.toISOString()).toBe('2026-09-03T18:00:00.000Z');
  });

  it('no se pasa lista del futuro', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, cuerpo({ fecha: '2026-09-08' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('más de 30 días atrás ya no es un pase de lista', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, cuerpo({ fecha: '2026-07-01' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza una fecha que no es una fecha', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, cuerpo({ fecha: 'ayer' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('la ventana del día se calcula en el calendario del colegio', async () => {
    const prisma = prismaMock();
    const { svc } = servicio(prisma);

    await svc.registrar('t1', docente, cuerpo({ fecha: '2026-09-03' }));

    const { gte, lt } = prisma.asistenciaMarcaje.findFirst.mock.calls[0][0].where.ocurrioEn;
    expect((gte as Date).toISOString()).toBe('2026-09-03T06:00:00.000Z');
    expect((lt as Date).toISOString()).toBe('2026-09-04T06:00:00.000Z');
  });
});

describe('AsistenciaManualService — límites de la petición', () => {
  it('sin alumnos no hay lista que pasar', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, { alumnoIds: [], motivo: 'lector muerto' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('el plantel entero de una tacada, no', async () => {
    const { svc } = servicio(prismaMock());
    const muchos = Array.from({ length: 201 }, (_, i) => `al${i}`);
    await expect(
      svc.registrar('t1', docente, { alumnoIds: muchos, motivo: 'lector muerto' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un sentido inventado no pasa', async () => {
    const { svc } = servicio(prismaMock());
    await expect(
      svc.registrar('t1', docente, cuerpo({ sentido: 'DESCONOCIDO' as never })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
