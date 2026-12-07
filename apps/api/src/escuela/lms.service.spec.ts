import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { AulaController } from './aula.controller';
import { DocentesService } from './docentes.service';
import { LmsService } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

function prismaMock() {
  return {
    grupoEscolar: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ nombre: '1o A', archivadoEn: null }),
    },
    curso: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'c-nuevo', nombre: 'Historia' }),
    },
    eventoCalendario: { findMany: jest.fn().mockResolvedValue([]) },
    alumno: { findMany: jest.fn().mockResolvedValue([]) },
    // Bloque 3: las clases de un alumno salen de sus inscripciones.
    inscripcionSeccion: { findMany: jest.fn().mockResolvedValue([]) },
    // S3-ACADEMICO — de aquí sale la vigencia del docente.
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    docenteCurso: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'dc-1' }),
    },
    // T1-CALIFICAR
    tarea: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    intentoEntrega: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
    excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null) },
    entrega: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
    },
    usuario: { findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn() },
    rubrica: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    $transaction: jest.fn(),
  };
}

/**
 * `$transaction(cb)` con el mismo mock dentro: lo que se comprueba es que las
 * dos escrituras del alta de curso van juntas, no la semántica de Postgres.
 */
function conTransaccion(prisma: ReturnType<typeof prismaMock>) {
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  return prisma;
}

function actor(
  parcial: Partial<UsuarioActual> & Pick<UsuarioActual, 'id' | 'rol'>,
): UsuarioActual {
  return {
    email: 'a@b.c',
    nombre: 'Test',
    tenantId: 't1',
    tutorId: null,
    ...parcial,
  };
}

/** El único método de PortalFamiliaService que usa el aula. */
function familiaReal(): PortalFamiliaService {
  return new PortalFamiliaService(
    null as never,
    null as never,
    null as never,
  );
}

describe('LmsService: alcance del aula', () => {
  it('sin alcance (staff) consulta el plantel entero', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.grupos('t1');
    await svc.cursos('t1');

    // un grupo archivado (B-3) ya no sale en los selectores de nadie
    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', archivadoEn: null });
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
  });

  it('con alcance de tutor recorta grupos y cursos a los grupos de sus hijos', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.grupos('t1', { grupoIds: ['g-1o-a'] });
    await svc.cursos('t1', { grupoIds: ['g-1o-a'] });

    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      archivadoEn: null,
      id: { in: ['g-1o-a'] },
    });
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      grupoId: { in: ['g-1o-a'] },
    });
  });

  it('el calendario del tutor conserva los eventos del plantel (sin curso)', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.eventosCalendario('t1', undefined, undefined, { grupoIds: ['g-1o-a'] });

    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { curso: { grupoId: { in: ['g-1o-a'] } } },
    ]);
  });

  it('el calendario de staff no lleva filtro por grupo', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.eventosCalendario('t1');

    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toBeUndefined();
  });

  it('un curso de otro grupo se ve como inexistente para el tutor', async () => {
    const prisma = prismaMock();
    prisma.curso.findFirst.mockResolvedValue(null);
    const svc = new LmsService(prisma as never);

    await expect(
      svc.curso('t1', 'curso-de-otro-grupo', { grupoIds: ['g-1o-a'] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.curso.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'curso-de-otro-grupo',
      tenantId: 't1',
      grupoId: { in: ['g-1o-a'] },
    });
  });

  it('gruposDelTutor deduplica y descarta alumnos sin grupo', async () => {
    const prisma = prismaMock();
    prisma.alumno.findMany.mockResolvedValue([
      { grupoId: 'g-1o-a' },
      { grupoId: 'g-1o-a' },
      { grupoId: null },
      { grupoId: 'g-maternal' },
    ]);
    const svc = new LmsService(prisma as never);

    expect(await svc.gruposDelTutor('t1', 'tut-1')).toEqual(['g-1o-a', 'g-maternal']);
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      tutores: { some: { tutorId: 'tut-1' } },
    });
  });
});

describe('AulaController: quién recibe el recorte', () => {
  /**
   * S3-ACADEMICO — esta prueba decía antes «un DOCENTE sigue viendo el plantel
   * completo». Dejó de ser cierto a propósito: con `DocenteCurso.hasta` la
   * suplente de marzo tiene que dejar de ver el grupo en mayo, y eso solo
   * funciona si el aula se recorta a los cursos vigentes. Dirección,
   * administración y operación siguen viendo el colegio entero.
   */
  it('un DOCENTE solo ve los cursos que da hoy', async () => {
    const prisma = prismaMock();
    prisma.docenteCurso.findMany.mockResolvedValue([{ cursoId: 'c-mate-1a' }]);
    prisma.curso.findMany.mockResolvedValue([{ grupoId: 'g-1o-a' }]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.cursos('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    const where = prisma.curso.findMany.mock.calls.at(-1)[0].where;
    expect(where).toEqual({ tenantId: 't1', id: { in: ['c-mate-1a'] } });
  });

  it('administración y rectoría siguen viendo el plantel completo', async () => {
    for (const quien of [
      actor({ id: 'u-adm', rol: 'ADMIN' }),
      actor({ id: 'u-rec', rol: 'DIRECTOR', rolReal: 'RECTOR' }),
    ]) {
      const prisma = prismaMock();
      const lms = new LmsService(prisma as never);
      const ctrl = new AulaController(
        lms,
        prisma as never,
        familiaReal(),
        new DocentesService(prisma as never), {} as never,
      );

      await ctrl.grupos('t1', quien);

      expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', archivadoEn: null });
      expect(prisma.alumno.findMany).not.toHaveBeenCalled();
      expect(prisma.docenteCurso.findMany).not.toHaveBeenCalled();
      expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
    }
  });

  it('un DIRECTOR ve solo los grupos de su nivel o carrera (05-12-2026, a)', async () => {
    const prisma = prismaMock();
    prisma.asignacionDeAlcance.findMany.mockResolvedValue([
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
      { papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' },
    ]);
    prisma.grupoEscolar.findMany
      .mockResolvedValueOnce([{ id: 'g-1p' }, { id: 'g-isc' }]) // dondeGrupo
      .mockResolvedValueOnce([]); // lms.grupos
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.grupos('t1', actor({ id: 'u-dir', rol: 'DIRECTOR' }));

    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      OR: [{ nivel: { in: ['PRIMARIA'] } }, { programaId: { in: ['prog-isc'] } }],
    });
    expect(prisma.grupoEscolar.findMany.mock.calls[1][0].where).toEqual({
      tenantId: 't1',
      archivadoEn: null,
      id: { in: ['g-1p', 'g-isc'] },
    });
  });

  it('un DIRECTOR sin nivel ni carrera no ve ningún grupo: 403 que dice qué hacer', async () => {
    const prisma = prismaMock();
    const ctrl = new AulaController(
      new LmsService(prisma as never),
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );
    await expect(ctrl.grupos('t1', actor({ id: 'u-dir', rol: 'DIRECTOR' }))).rejects.toThrow(
      /pide a administración que te la asigne/i,
    );
  });

  it('un DOCENTE con la vigencia vencida no ve ningún curso', async () => {
    const prisma = prismaMock();
    // La consulta filtra en SQL: sin filas vigentes, la lista de cursos es [].
    prisma.docenteCurso.findMany.mockResolvedValue([]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.cursos('t1', actor({ id: 'u-suplente', rol: 'DOCENTE' }));

    expect(prisma.curso.findMany.mock.calls.at(-1)[0].where).toEqual({
      tenantId: 't1',
      id: { in: [] },
    });
  });

  it('el recorte del docente pregunta a la base por la vigencia, no por el campo viejo', async () => {
    const prisma = prismaMock();
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.cursos('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    const where = prisma.docenteCurso.findMany.mock.calls[0][0].where;
    expect(where.usuarioId).toBe('u-doc');
    expect(where.desde.lte).toBeInstanceOf(Date);
    expect(where.OR).toEqual([{ hasta: null }, { hasta: { gt: expect.any(Date) } }]);
  });

  it('un DOCENTE no puede crear tarea en un curso que no da', async () => {
    const prisma = prismaMock();
    prisma.docenteCurso.findFirst.mockResolvedValue(null);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await expect(
      ctrl.crearTarea('t1', 'c-ajeno', actor({ id: 'u-doc', rol: 'DOCENTE' }), {
        titulo: 'Tarea',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('el calendario del docente se recorta a los eventos de sus cursos', async () => {
    const prisma = prismaMock();
    prisma.docenteCurso.findMany.mockResolvedValue([{ cursoId: 'c-mate-1a' }]);
    prisma.curso.findMany.mockResolvedValue([{ grupoId: 'g-1o-a' }]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.calendario('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { cursoId: { in: ['c-mate-1a'] } },
    ]);
  });

  it('un TUTOR solo ve el aula de sus hijos', async () => {
    const prisma = prismaMock();
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-1', grupoId: 'g-1o-a' }]);
    prisma.inscripcionSeccion.findMany.mockResolvedValue([{ cursoId: 'c-mate-1a' }]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await ctrl.cursos('t1', actor({ id: 'u-tut', rol: 'TUTOR', tutorId: 'tut-1' }));

    // Bloque 3: las clases en las que están inscritos sus hijos, no «las del grupo».
    expect(prisma.inscripcionSeccion.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      alumnoId: { in: ['al-1'] },
      estado: 'INSCRITO',
    });
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      id: { in: ['c-mate-1a'] },
    });
  });

  it('un TUTOR sin hijos vinculados no ve ningún curso, pero sí el calendario general', async () => {
    const prisma = prismaMock();
    prisma.alumno.findMany.mockResolvedValue([]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );
    const quien = actor({ id: 'u-tut', rol: 'TUTOR', tutorId: 'tut-1' });

    await ctrl.cursos('t1', quien);
    await ctrl.calendario('t1', quien);

    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      id: { in: [] },
    });
    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { cursoId: { in: [] } },
    ]);
  });

  it('un TUTOR sin expediente de familia recibe 403 antes de tocar la base', async () => {
    const prisma = prismaMock();
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await expect(
      ctrl.grupos('t1', actor({ id: 'u-tut', rol: 'TUTOR', tutorId: null })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.grupoEscolar.findMany).not.toHaveBeenCalled();
  });

  it('nadie escribe ya en el hilo público de una tarea: los comentarios son privados (05-12-2026, d)', () => {
    const prisma = prismaMock();
    const ctrl = new AulaController(
      new LmsService(prisma as never),
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );
    expect(() => ctrl.comentar()).toThrow(ForbiddenException);
    expect(() => ctrl.comentar()).toThrow(/Mensajes privados/);
  });

  it('un DOCENTE no puede leer comentarios de tarea ajena', async () => {
    const prisma = {
      ...prismaMock(),
      tarea: {
        findFirst: jest.fn().mockResolvedValue({
          cursoId: 'c-ajeno',
          curso: { grupoId: 'g-otro' },
        }),
      },
    };
    prisma.docenteCurso.findFirst.mockResolvedValue(null);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );

    await expect(
      ctrl.comentarios('t1', 't-1', actor({ id: 'u-doc', rol: 'DOCENTE' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

// ══════════════════════════════════════════════════════════════════════════
// T1-CALIFICAR
// ══════════════════════════════════════════════════════════════════════════

const TAREA_BASE = {
  id: 't-1',
  titulo: 'Ensayo sobre el agua',
  venceEn: new Date('2026-09-05T23:59:00.000Z'),
  curso: {
    id: 'c-mate-1a',
    nombre: 'Matemáticas',
    grupoId: 'g-1o-a',
    grupo: { id: 'g-1o-a', nombre: '1° A' },
  },
  rubrica: null,
};

function alumnoDe(id: string, nombre: string, extra: Record<string, unknown> = {}) {
  const a = { id, activo: true, grupoId: 'g-1o-a', persona: { nombre }, ...extra };
  // Bloque 3: la regla de grupo fijo lo tiene inscrito en las clases de su grupo, y en ninguna otra.
  return { ...a, inscripcionesSeccion: a.grupoId === 'g-1o-a' ? [{ id: `ins-${id}` }] : [] };
}

function entregaDe(
  id: string,
  alumnoId: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    alumnoId,
    enviadaEn: new Date('2026-09-01T10:00:00.000Z'),
    calificacion: null,
    observacion: null,
    calificadaEn: null,
    calificadaPor: null,
    registradaPor: null,
    ...extra,
  };
}

describe('LmsService: la lista de entregas de una tarea', () => {
  function conMatricula(prisma: ReturnType<typeof prismaMock>, entregas: unknown[]) {
    prisma.tarea.findFirst.mockResolvedValue(TAREA_BASE);
    prisma.entrega.findMany.mockResolvedValue(entregas);
    prisma.alumno.findMany.mockResolvedValue([
      alumnoDe('al-1', 'Ana Ruiz'),
      alumnoDe('al-2', 'Bruno Paz'),
      alumnoDe('al-3', 'Carla Sol'),
    ]);
    return prisma;
  }

  it('lista a quien NO entregó, que es la pregunta que un contador no contesta', async () => {
    const prisma = conMatricula(prismaMock(), [
      entregaDe('e-1', 'al-2', {
        enviadaEn: new Date('2026-09-04T10:00:00.000Z'),
        calificacion: 90,
        observacion: 'Muy bien argumentado.',
        calificadaEn: new Date('2026-09-06T10:00:00.000Z'),
        calificadaPor: { id: 'u-doc', nombre: 'Laura', email: 'l@c.mx' },
      }),
    ]);
    const svc = new LmsService(prisma as never);

    const lista = await svc.entregasDeTarea('t1', 't-1');

    expect(lista.filas.map((f) => [f.nombre, f.entrego])).toEqual([
      ['Ana Ruiz', false],
      ['Bruno Paz', true],
      ['Carla Sol', false],
    ]);
    expect(lista.resumen).toMatchObject({
      matriculados: 3,
      entregadas: 1,
      sinEntregar: 2,
      calificadas: 1,
      porCalificar: 0,
      promedio: 90,
    });
  });

  it('no hace una consulta por alumno: cuatro consultas y ni una más', async () => {
    const prisma = conMatricula(prismaMock(), [
      entregaDe('e-1', 'al-1'),
      entregaDe('e-2', 'al-2'),
    ]);
    const svc = new LmsService(prisma as never);

    await svc.entregasDeTarea('t1', 't-1');

    expect(prisma.tarea.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.entrega.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.alumno.findMany).toHaveBeenCalledTimes(1);
    // Los intentos de toda la tarea, de una vez: quién se califica en la entrega.
    expect(prisma.intentoEntrega.findMany).toHaveBeenCalledTimes(1);
  });

  it('quien entregó y ya no está en el grupo sigue en la lista, marcado', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue(TAREA_BASE);
    prisma.entrega.findMany.mockResolvedValue([
      entregaDe('e-9', 'al-mudado', { calificacion: 70 }),
    ]);
    prisma.alumno.findMany.mockResolvedValue([
      alumnoDe('al-1', 'Ana Ruiz'),
      alumnoDe('al-mudado', 'Zoe Vega', { grupoId: 'g-1o-b' }),
    ]);
    const svc = new LmsService(prisma as never);

    const lista = await svc.entregasDeTarea('t1', 't-1');

    const zoe = lista.filas.find((f) => f.alumnoId === 'al-mudado');
    expect(zoe).toMatchObject({ entrego: true, enElGrupo: false, calificacion: 70 });
    // No cuenta como matriculada, pero su entrega existió y su 70 también.
    expect(lista.resumen).toMatchObject({ matriculados: 1, entregadas: 1, sinEntregar: 1 });
    // La consulta pide el grupo Y a quien entregó: sin el OR, Zoe desaparece
    // de la lista y su nota con ella.
    expect(prisma.alumno.findMany.mock.calls[0][0].where.OR).toEqual([
      { inscripcionesSeccion: { some: { cursoId: 'c-mate-1a', estado: 'INSCRITO' } }, activo: true },
      { id: { in: ['al-mudado'] } },
    ]);
  });

  it('marca fuera de plazo lo que llegó tarde, y nada si la tarea no vence', async () => {
    const tarde = entregaDe('e-1', 'al-1', { enviadaEn: new Date('2026-09-06T08:00:00.000Z') });

    const conVencimiento = prismaMock();
    conVencimiento.tarea.findFirst.mockResolvedValue(TAREA_BASE);
    conVencimiento.entrega.findMany.mockResolvedValue([tarde]);
    conVencimiento.alumno.findMany.mockResolvedValue([alumnoDe('al-1', 'Ana Ruiz')]);
    const conFecha = await new LmsService(conVencimiento as never).entregasDeTarea('t1', 't-1');
    expect(conFecha.filas[0].fueraDePlazo).toBe(true);
    expect(conFecha.resumen.fueraDePlazo).toBe(1);

    const sinVencimiento = prismaMock();
    sinVencimiento.tarea.findFirst.mockResolvedValue({ ...TAREA_BASE, venceEn: null });
    sinVencimiento.entrega.findMany.mockResolvedValue([tarde]);
    sinVencimiento.alumno.findMany.mockResolvedValue([alumnoDe('al-1', 'Ana Ruiz')]);
    const sinFecha = await new LmsService(sinVencimiento as never).entregasDeTarea('t1', 't-1');
    // `null`, no `false`: una tarea sin fecha no se puede entregar tarde, y
    // decir «a tiempo» sería afirmar algo que nadie comprobó.
    expect(sinFecha.filas[0].fueraDePlazo).toBeNull();
  });

  it('la cola de trabajo es «entregó y sigue sin nota», no «no tiene nota»', async () => {
    const prisma = conMatricula(prismaMock(), [entregaDe('e-1', 'al-1')]);
    const svc = new LmsService(prisma as never);

    const lista = await svc.entregasDeTarea('t1', 't-1');

    expect(lista.resumen.porCalificar).toBe(1);
    expect(lista.resumen.sinEntregar).toBe(2);
    expect(lista.resumen.promedio).toBeNull();
  });

  it('una tarea de otro colegio no existe', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue(null);
    const svc = new LmsService(prisma as never);

    await expect(svc.entregasDeTarea('t1', 't-ajena')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('LmsService: calificar una entrega', () => {
  function conEntrega(parcial: Record<string, unknown> = {}) {
    const prisma = prismaMock();
    prisma.entrega.findFirst.mockResolvedValue({
      id: 'e-1',
      calificacion: null,
      observacion: null,
      ...parcial,
    });
    prisma.entrega.update.mockResolvedValue({ id: 'e-1' });
    return prisma;
  }

  function loGuardado(prisma: ReturnType<typeof prismaMock>) {
    return prisma.entrega.update.mock.calls[0][0].data;
  }

  it('escribe la nota, el texto y la autoría', async () => {
    const prisma = conEntrega();
    const svc = new LmsService(prisma as never);

    await svc.calificarEntrega(
      't1',
      't-1',
      'e-1',
      { id: 'u-doc' },
      { calificacion: 88, observacion: '  Buen trabajo, cuida la ortografía.  ' },
    );

    const data = loGuardado(prisma);
    expect(data.calificacion).toBe(88);
    expect(data.observacion).toBe('Buen trabajo, cuida la ortografía.');
    expect(data.calificadaPorId).toBe('u-doc');
    expect(data.calificadaEn).toBeInstanceOf(Date);
  });

  it('una entrega de otra tarea no se califica desde esta', async () => {
    const prisma = prismaMock();
    prisma.entrega.findFirst.mockResolvedValue(null);
    const svc = new LmsService(prisma as never);

    await expect(
      svc.calificarEntrega('t1', 't-1', 'e-de-otro-curso', { id: 'u-doc' }, { calificacion: 10 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    // El `where` ata la entrega a la tarea Y al colegio: con el permiso del
    // curso propio, un id de otro curso escribiría en el ajeno.
    expect(prisma.entrega.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'e-de-otro-curso',
      tareaId: 't-1',
      tarea: { curso: { tenantId: 't1' } },
    });
  });

  it('rechaza lo que está fuera de la escala del colegio', async () => {
    const svc = new LmsService(conEntrega() as never);

    await expect(
      svc.calificarEntrega('t1', 't-1', 'e-1', { id: 'u-doc' }, { calificacion: 120 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.calificarEntrega('t1', 't-1', 'e-1', { id: 'u-doc' }, { calificacion: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una petición vacía no borra nada por accidente', async () => {
    const prisma = conEntrega({ calificacion: 90, observacion: 'Bien' });
    const svc = new LmsService(prisma as never);

    await expect(
      svc.calificarEntrega('t1', 't-1', 'e-1', { id: 'u-doc' }, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.entrega.update).not.toHaveBeenCalled();
  });

  it('guardar solo la nota no borra la retroalimentación que ya estaba', async () => {
    const prisma = conEntrega({ calificacion: 70, observacion: 'Revisa el punto 3.' });
    const svc = new LmsService(prisma as never);

    await svc.calificarEntrega('t1', 't-1', 'e-1', { id: 'u-doc' }, { calificacion: 95 });

    expect(loGuardado(prisma)).toMatchObject({
      calificacion: 95,
      observacion: 'Revisa el punto 3.',
    });
  });

  it('la retroalimentación pasa por el saneado de avisos: la CURP no se guarda en claro', async () => {
    const prisma = conEntrega();
    const svc = new LmsService(prisma as never);

    await svc.calificarEntrega(
      't1',
      't-1',
      'e-1',
      { id: 'u-doc' },
      { observacion: 'Falta la CURP RUIA100205HDFZZZ01 en la portada.' },
    );

    expect(loGuardado(prisma).observacion).toBe('Falta la CURP [redactado] en la portada.');
  });

  it('un texto interminable se rechaza antes de guardarlo', async () => {
    const prisma = conEntrega();
    const svc = new LmsService(prisma as never);

    await expect(
      svc.calificarEntrega(
        't1',
        't-1',
        'e-1',
        { id: 'u-doc' },
        { observacion: 'a'.repeat(LmsService.MAX_OBSERVACION + 1) },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.entrega.update).not.toHaveBeenCalled();
  });

  it('borrar la nota y el texto deja la entrega otra vez sin revisar', async () => {
    const prisma = conEntrega({ calificacion: 60, observacion: 'Rehacer' });
    const svc = new LmsService(prisma as never);

    await svc.calificarEntrega(
      't1',
      't-1',
      'e-1',
      { id: 'u-doc' },
      { calificacion: null, observacion: '   ' },
    );

    // Un «revisada el martes» sobre una entrega sin nada es una mentira en la
    // única columna que contesta «¿ya me la revisaron?».
    expect(loGuardado(prisma)).toMatchObject({
      calificacion: null,
      observacion: null,
      calificadaEn: null,
      calificadaPorId: null,
    });
  });

  it('un cero es una calificación, no un campo vacío', async () => {
    const prisma = conEntrega();
    const svc = new LmsService(prisma as never);

    await svc.calificarEntrega('t1', 't-1', 'e-1', { id: 'u-doc' }, { calificacion: 0 });

    const data = loGuardado(prisma);
    expect(data.calificacion).toBe(0);
    expect(data.calificadaEn).toBeInstanceOf(Date);
    expect(data.calificadaPorId).toBe('u-doc');
  });
});

describe('LmsService: quién registró la entrega', () => {
  it('la entrega anota quién pulsó «entregado», al crear y al reentregar', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.entregar('t-1', 'al-1', { usuarioId: 'u-doc', rol: 'DOCENTE' });

    const args = prisma.entrega.upsert.mock.calls[0][0];
    expect(args.create).toMatchObject({ registradaPorId: 'u-doc' });
    expect(args.update).toMatchObject({ registradaPorId: 'u-doc' });
  });
});

describe('LmsService: un curso no debe nacer sin maestro', () => {
  it('con docente, el curso y su asignación TITULAR entran juntos o no entran', async () => {
    const prisma = conTransaccion(prismaMock());
    prisma.usuario.findFirst.mockResolvedValue({ id: 'u-doc' });
    const svc = new LmsService(prisma as never);

    await svc.crearCurso('t1', 'g-1o-a', 'Historia', 'u-doc');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.docenteCurso.create.mock.calls[0][0].data).toMatchObject({
      cursoId: 'c-nuevo',
      usuarioId: 'u-doc',
      papel: 'TITULAR',
    });
  });

  it('un grupo archivado o de otro plantel no recibe cursos', async () => {
    const archivado = conTransaccion(prismaMock());
    archivado.grupoEscolar.findFirst.mockResolvedValue({ nombre: '1o A', archivadoEn: new Date() });
    await expect(new LmsService(archivado as never).crearCurso('t1', 'g-1o-a', 'Historia')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(archivado.curso.create).not.toHaveBeenCalled();

    const ajeno = conTransaccion(prismaMock());
    ajeno.grupoEscolar.findFirst.mockResolvedValue(null);
    await expect(new LmsService(ajeno as never).crearCurso('t1', 'g-ajeno', 'Historia')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(ajeno.grupoEscolar.findFirst.mock.calls[0][0].where).toEqual({ id: 'g-ajeno', tenantId: 't1' });
    expect(ajeno.curso.create).not.toHaveBeenCalled();
  });

  it('un docente que no existe no deja un curso mudo detrás', async () => {
    const prisma = conTransaccion(prismaMock());
    prisma.usuario.findFirst.mockResolvedValue(null);
    const svc = new LmsService(prisma as never);

    await expect(svc.crearCurso('t1', 'g-1o-a', 'Historia', 'u-fantasma')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.curso.create).not.toHaveBeenCalled();
  });

  it('sin docente el curso se crea, pero la respuesta lo dice en voz alta', async () => {
    const prisma = conTransaccion(prismaMock());
    const svc = new LmsService(prisma as never);

    const curso = await svc.crearCurso('t1', 'g-1o-a', 'Historia');

    expect(curso.sinDocente).toBe(true);
    expect(curso.avisoDocente).toContain('sin docente');
    expect(prisma.docenteCurso.create).not.toHaveBeenCalled();
  });
});

describe('LmsService: colgar una rúbrica de una tarea', () => {
  it('una rúbrica de otro curso no se puede colgar', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue({ id: 't-1', cursoId: 'c-mate-1a' });
    prisma.rubrica.findFirst.mockResolvedValue(null);
    const svc = new LmsService(prisma as never);

    await expect(svc.fijarRubricaDeTarea('t1', 't-1', 'r-de-otro')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // Vale la del propio curso o la suelta, que es plantilla del plantel.
    expect(prisma.rubrica.findFirst.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { cursoId: 'c-mate-1a' },
    ]);
    expect(prisma.tarea.update).not.toHaveBeenCalled();
  });

  it('descolgarla no comprueba ninguna rúbrica', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue({ id: 't-1', cursoId: 'c-mate-1a' });
    const svc = new LmsService(prisma as never);

    await svc.fijarRubricaDeTarea('t1', 't-1', null);

    expect(prisma.rubrica.findFirst).not.toHaveBeenCalled();
    expect(prisma.tarea.update.mock.calls[0][0].data).toEqual({ rubricaId: null });
  });
});

describe('AulaController: quién puede calificar', () => {
  function controlador(prisma: ReturnType<typeof prismaMock>) {
    return new AulaController(
      new LmsService(prisma as never),
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never), {} as never,
    );
  }

  it('un DOCENTE que no da el curso no ve la lista de entregas', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-ajeno' });
    prisma.docenteCurso.findFirst.mockResolvedValue(null);

    await expect(
      controlador(prisma).entregas('t1', 't-1', actor({ id: 'u-doc', rol: 'DOCENTE' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.entrega.findMany).not.toHaveBeenCalled();
  });

  it('un TUTOR no entra a la lista nominal del grupo aunque entre al resto del aula', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-mate-1a' });

    await expect(
      controlador(prisma).entregas(
        't1',
        't-1',
        actor({ id: 'u-tut', rol: 'TUTOR', tutorId: 'tut-1' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un DOCENTE con la suplencia vencida no puede escribir la nota', async () => {
    const prisma = prismaMock();
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-mate-1a' });
    prisma.docenteCurso.findFirst.mockResolvedValue(null);

    await expect(
      controlador(prisma).calificarEntrega(
        't1',
        't-1',
        'e-1',
        actor({ id: 'u-suplente', rol: 'DOCENTE' }),
        { calificacion: 100 },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.entrega.update).not.toHaveBeenCalled();
  });

  it('dirección califica sin figurar en DocenteCurso', async () => {
    const prisma = prismaMock();
    // El curso es de este plantel: dirección solo toca cursos de su colegio y de su nivel o carrera.
    prisma.asignacionDeAlcance.findMany.mockResolvedValue([
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    prisma.curso.findFirst.mockResolvedValue({
      id: 'c-mate-1a',
      grupo: { nivel: 'PRIMARIA', programaId: null },
    });
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-mate-1a' });
    prisma.entrega.findFirst.mockResolvedValue({
      id: 'e-1',
      calificacion: null,
      observacion: null,
    });
    prisma.entrega.update.mockResolvedValue({ id: 'e-1' });

    await controlador(prisma).calificarEntrega(
      't1',
      't-1',
      'e-1',
      actor({ id: 'u-dir', rol: 'DIRECTOR' }),
      { calificacion: 75 },
    );

    expect(prisma.docenteCurso.findFirst).not.toHaveBeenCalled();
    expect(prisma.entrega.update.mock.calls[0][0].data.calificacion).toBe(75);
  });

  it('una dirección de otro nivel no califica en un curso que no es suyo', async () => {
    const prisma = prismaMock();
    prisma.asignacionDeAlcance.findMany.mockResolvedValue([
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    prisma.curso.findFirst.mockResolvedValue({
      id: 'c-isc',
      grupo: { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' },
    });
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-isc' });

    await expect(
      controlador(prisma).calificarEntrega(
        't1',
        't-1',
        'e-1',
        actor({ id: 'u-dir', rol: 'DIRECTOR' }),
        { calificacion: 75 },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.entrega.update).not.toHaveBeenCalled();
  });

  it('un campo ausente no llega al servicio como «bórralo»', async () => {
    const prisma = prismaMock();
    // El curso es de este plantel: dirección solo toca cursos de su colegio.
    prisma.curso.findFirst.mockResolvedValue({ id: 'c-mate-1a' });
    prisma.tarea.findFirst.mockResolvedValue({ cursoId: 'c-mate-1a' });
    prisma.entrega.findFirst.mockResolvedValue({
      id: 'e-1',
      calificacion: 50,
      observacion: 'Lo de siempre',
    });
    prisma.entrega.update.mockResolvedValue({ id: 'e-1' });

    // Solo texto: la nota que ya estaba se conserva.
    await controlador(prisma).calificarEntrega(
      't1',
      't-1',
      'e-1',
      actor({ id: 'u-adm', rol: 'ADMIN' }),
      { observacion: 'Mejoró mucho.' },
    );

    expect(prisma.entrega.update.mock.calls[0][0].data).toMatchObject({
      calificacion: 50,
      observacion: 'Mejoró mucho.',
    });
  });
});
