import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { AulaController } from './aula.controller';
import { DocentesService } from './docentes.service';
import { LmsService } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

function prismaMock() {
  return {
    grupoEscolar: { findMany: jest.fn().mockResolvedValue([]) },
    curso: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    eventoCalendario: { findMany: jest.fn().mockResolvedValue([]) },
    alumno: { findMany: jest.fn().mockResolvedValue([]) },
    rubrica: { findMany: jest.fn().mockResolvedValue([]) },
    // S3-ACADEMICO — de aquí sale la vigencia del docente.
    docenteCurso: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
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

    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
  });

  it('con alcance de tutor recorta grupos y cursos a los grupos de sus hijos', async () => {
    const prisma = prismaMock();
    const svc = new LmsService(prisma as never);

    await svc.grupos('t1', { grupoIds: ['g-1o-a'] });
    await svc.cursos('t1', { grupoIds: ['g-1o-a'] });

    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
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
      new DocentesService(prisma as never),
    );

    await ctrl.cursos('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    const where = prisma.curso.findMany.mock.calls.at(-1)[0].where;
    expect(where).toEqual({ tenantId: 't1', id: { in: ['c-mate-1a'] } });
  });

  it('un DIRECTOR sigue viendo el plantel completo', async () => {
    const prisma = prismaMock();
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never),
    );

    await ctrl.grupos('t1', actor({ id: 'u-dir', rol: 'DIRECTOR' }));

    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
    expect(prisma.docenteCurso.findMany).not.toHaveBeenCalled();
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
      new DocentesService(prisma as never),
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
      new DocentesService(prisma as never),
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
      new DocentesService(prisma as never),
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
      new DocentesService(prisma as never),
    );

    await ctrl.calendario('t1', actor({ id: 'u-doc', rol: 'DOCENTE' }));

    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { cursoId: { in: ['c-mate-1a'] } },
    ]);
  });

  it('un TUTOR solo ve el aula de sus hijos', async () => {
    const prisma = prismaMock();
    prisma.alumno.findMany.mockResolvedValue([{ grupoId: 'g-1o-a' }]);
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never),
    );

    await ctrl.cursos('t1', actor({ id: 'u-tut', rol: 'TUTOR', tutorId: 'tut-1' }));

    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      grupoId: { in: ['g-1o-a'] },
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
      new DocentesService(prisma as never),
    );
    const quien = actor({ id: 'u-tut', rol: 'TUTOR', tutorId: 'tut-1' });

    await ctrl.cursos('t1', quien);
    await ctrl.calendario('t1', quien);

    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      grupoId: { in: [] },
    });
    expect(prisma.eventoCalendario.findMany.mock.calls[0][0].where.OR).toEqual([
      { cursoId: null },
      { curso: { grupoId: { in: [] } } },
    ]);
  });

  it('un TUTOR sin expediente de familia recibe 403 antes de tocar la base', async () => {
    const prisma = prismaMock();
    const lms = new LmsService(prisma as never);
    const ctrl = new AulaController(
      lms,
      prisma as never,
      familiaReal(),
      new DocentesService(prisma as never),
    );

    await expect(
      ctrl.grupos('t1', actor({ id: 'u-tut', rol: 'TUTOR', tutorId: null })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.grupoEscolar.findMany).not.toHaveBeenCalled();
  });

  it('un DOCENTE no puede comentar en tarea ajena', async () => {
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
      new DocentesService(prisma as never),
    );

    await expect(
      ctrl.comentar('t1', 't-1', actor({ id: 'u-doc', rol: 'DOCENTE' }), { cuerpo: 'Hola' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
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
      new DocentesService(prisma as never),
    );

    await expect(
      ctrl.comentarios('t1', 't-1', actor({ id: 'u-doc', rol: 'DOCENTE' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
