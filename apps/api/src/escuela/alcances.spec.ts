import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AlcancesService } from './alcances.service';
import { DocentesService } from './docentes.service';

/**
 * CUENTAS-F1 — coordinador de nivel y titular de grupo amplían lo que un
 * docente VE, nunca lo que puede calificar.
 */

describe('AlcancesService.asignar', () => {
  function armar(usuario: unknown = { id: 'u1', rol: 'DOCENTE' }, grupo: unknown = { id: 'g1' }) {
    const prisma = {
      usuario: { findFirst: jest.fn().mockResolvedValue(usuario) },
      grupoEscolar: { findFirst: jest.fn().mockResolvedValue(grupo) },
      asignacionDeAlcance: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'as1', ...data })),
      },
    };
    return { prisma, svc: new AlcancesService(prisma as never) };
  }

  it('da la coordinación de un nivel a un docente', async () => {
    const { prisma, svc } = armar();
    await svc.asignar('t1', { usuarioId: 'u1', papel: 'COORDINADOR_NIVEL', nivel: 'SECUNDARIA' }, 'dir');
    expect(prisma.asignacionDeAlcance.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't1',
      usuarioId: 'u1',
      papel: 'COORDINADOR_NIVEL',
      nivel: 'SECUNDARIA',
      grupoId: null,
      creadoPorId: 'dir',
    });
  });

  it('busca el usuario y el grupo dentro del plantel, no en otro', async () => {
    const { prisma, svc } = armar();
    await svc.asignar('t1', { usuarioId: 'u1', papel: 'TITULAR_GRUPO', grupoId: 'g1' }, 'dir');
    expect(prisma.usuario.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: 't1' });
    expect(prisma.grupoEscolar.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: 't1' });
  });

  it('rechaza un grupo de otro plantel', async () => {
    const { svc } = armar(undefined, null);
    await expect(
      svc.asignar('t1', { usuarioId: 'u1', papel: 'TITULAR_GRUPO', grupoId: 'g-ajeno' }, 'dir'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('no da papeles a quien no es docente', async () => {
    const { svc } = armar({ id: 'u1', rol: 'TUTOR' });
    await expect(
      svc.asignar('t1', { usuarioId: 'u1', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }, 'dir'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exige el nivel a un coordinador', async () => {
    const { svc } = armar();
    await expect(
      svc.asignar('t1', { usuarioId: 'u1', papel: 'COORDINADOR_NIVEL' }, 'dir'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AlcancesService.asignar: el alcance de una dirección (05-12-2026, a)', () => {
  const ADMIN = { id: 'adm', rol: 'ADMIN' as const };
  const DIR_PRIMARIA = { id: 'dir', rol: 'DIRECTOR' as const };

  function armar(usuario: unknown, filasDelActor: unknown[] = []) {
    const prisma = {
      usuario: { findFirst: jest.fn().mockResolvedValue(usuario) },
      programaAcademico: { findFirst: jest.fn().mockResolvedValue({ id: 'prog-isc' }) },
      grupoEscolar: {
        findFirst: jest.fn().mockResolvedValue({ id: 'g1', nivel: 'SECUNDARIA', programaId: null }),
      },
      asignacionDeAlcance: {
        findMany: jest.fn().mockResolvedValue(filasDelActor),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'as1', ...data })),
      },
    };
    return { prisma, svc: new AlcancesService(prisma as never) };
  }

  it('administración le da a una dirección su nivel', async () => {
    const { prisma, svc } = armar({ id: 'u-dir', rol: 'DIRECTOR' });
    await svc.asignar('t1', { usuarioId: 'u-dir', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }, 'adm', ADMIN);
    expect(prisma.asignacionDeAlcance.create.mock.calls[0][0].data).toMatchObject({
      usuarioId: 'u-dir',
      papel: 'COORDINADOR_NIVEL',
      nivel: 'PRIMARIA',
    });
  });

  it('o su carrera', async () => {
    const { prisma, svc } = armar({ id: 'u-dir', rol: 'DIRECTOR' });
    await svc.asignar('t1', { usuarioId: 'u-dir', papel: 'COORDINADOR_PROGRAMA', programaId: 'prog-isc' }, 'adm', ADMIN);
    expect(prisma.asignacionDeAlcance.create.mock.calls[0][0].data).toMatchObject({
      papel: 'COORDINADOR_PROGRAMA',
      programaId: 'prog-isc',
    });
  });

  it('a una dirección no se le asigna un grupo', async () => {
    const { svc } = armar({ id: 'u-dir', rol: 'DIRECTOR' });
    await expect(
      svc.asignar('t1', { usuarioId: 'u-dir', papel: 'TITULAR_GRUPO', grupoId: 'g1' }, 'adm', ADMIN),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una dirección con alcance NO se amplía el suyo ni le asigna a otra dirección', async () => {
    const { svc } = armar({ id: 'u-otra', rol: 'DIRECTOR' }, [
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    await expect(
      svc.asignar('t1', { usuarioId: 'u-otra', papel: 'COORDINADOR_NIVEL', nivel: 'UNIVERSIDAD' }, 'dir', DIR_PRIMARIA),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('solo administración y rectoría fijan el alcance de una dirección: control escolar y dirección académica no', async () => {
    // Entran «como» dirección (rol DIRECTOR con rolReal), no tienen recorte propio y antes pasaban por «administración».
    const CONTROL = { id: 'ce', rol: 'DIRECTOR' as const, rolReal: 'CONTROL_ESCOLAR' as const };
    const ACADEMICA = { id: 'da', rol: 'DIRECTOR' as const, rolReal: 'DIRECTOR_ACADEMICO' as const };
    const RECTOR = { id: 'rec', rol: 'DIRECTOR' as const, rolReal: 'RECTOR' as const };
    for (const actor of [CONTROL, ACADEMICA]) {
      const { prisma, svc } = armar({ id: 'u-dir', rol: 'DIRECTOR' });
      await expect(
        svc.asignar('t1', { usuarioId: 'u-dir', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }, actor.id, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.asignacionDeAlcance.create).not.toHaveBeenCalled();
    }
    const { prisma, svc } = armar({ id: 'u-dir', rol: 'DIRECTOR' });
    await svc.asignar('t1', { usuarioId: 'u-dir', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }, 'rec', RECTOR);
    expect(prisma.asignacionDeAlcance.create).toHaveBeenCalled();

    // Terminar el alcance de una dirección: lo mismo.
    const base = {
      asignacionDeAlcance: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'as9',
          nivel: 'PRIMARIA',
          programaId: null,
          hasta: null,
          usuario: { rol: 'DIRECTOR' },
          grupo: null,
        }),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
    };
    const s = new AlcancesService(base as never);
    await expect(s.terminar('t1', 'as9', CONTROL)).rejects.toBeInstanceOf(ForbiddenException);
    expect(base.asignacionDeAlcance.update).not.toHaveBeenCalled();
    await s.terminar('t1', 'as9', RECTOR);
    expect(base.asignacionDeAlcance.update).toHaveBeenCalled();
  });

  it('una dirección con alcance solo da a un docente lo que ella misma ve', async () => {
    const fuera = armar({ id: 'u-doc', rol: 'DOCENTE' }, [
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    await expect(
      fuera.svc.asignar('t1', { usuarioId: 'u-doc', papel: 'COORDINADOR_NIVEL', nivel: 'UNIVERSIDAD' }, 'dir', DIR_PRIMARIA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const dentro = armar({ id: 'u-doc', rol: 'DOCENTE' }, [
      { papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null },
    ]);
    await dentro.svc.asignar('t1', { usuarioId: 'u-doc', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }, 'dir', DIR_PRIMARIA);
    expect(dentro.prisma.asignacionDeAlcance.create).toHaveBeenCalled();
  });

  it('una dirección con alcance no termina la asignación de otra dirección', async () => {
    const prisma = {
      asignacionDeAlcance: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'as9',
          nivel: 'PRIMARIA',
          programaId: null,
          hasta: null,
          usuario: { rol: 'DIRECTOR' },
          grupo: null,
        }),
        findMany: jest.fn().mockResolvedValue([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]),
        update: jest.fn(),
      },
    };
    const svc = new AlcancesService(prisma as never);
    await expect(svc.terminar('t1', 'as9', DIR_PRIMARIA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.asignacionDeAlcance.update).not.toHaveBeenCalled();
    await svc.terminar('t1', 'as9', ADMIN);
    expect(prisma.asignacionDeAlcance.update).toHaveBeenCalled();
  });
});

describe('DocentesService: lectura con alcance', () => {
  function armar(asignaciones: unknown[], daClase: string[] = []) {
    const prisma = {
      docenteCurso: {
        findMany: jest.fn().mockResolvedValue(daClase.map((cursoId) => ({ cursoId }))),
      },
      curso: {
        findMany: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(
            where.id
              ? where.id.in.map((id: string) => ({ grupoId: `grupo-de-${id}` }))
              : where.grupoId.in.map((g: string) => ({ id: `curso-de-${g}` })),
          ),
        ),
      },
      grupoEscolar: {
        findMany: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(where.id ? where.id.in.map((id: string) => ({ id })) : [{ id: 'sec-1' }, { id: 'sec-2' }]),
        ),
      },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(asignaciones) },
    };
    return { prisma, svc: new DocentesService(prisma as never) };
  }

  it('el coordinador ve todos los grupos de su nivel del ciclo vigente', async () => {
    const { prisma, svc } = armar([{ papel: 'COORDINADOR_NIVEL', nivel: 'SECUNDARIA', grupoId: null }]);
    expect(await svc.grupoIdsVigentes('t1', 'u1')).toEqual(['sec-1', 'sec-2']);
    expect(prisma.grupoEscolar.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      nivel: { in: ['SECUNDARIA'] },
      ciclo: { vigente: true },
    });
  });

  it('la asignación se lee con vigencia: desde ya empezó y hasta no ha llegado', async () => {
    const { prisma, svc } = armar([]);
    const ahora = new Date('2026-12-02T12:00:00Z');
    await svc.grupoIdsDeAlcance('t1', 'u1', ahora);
    expect(prisma.asignacionDeAlcance.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
      usuarioId: 'u1',
      desde: { lte: ahora },
      OR: [{ hasta: null }, { hasta: { gt: ahora } }],
    });
  });

  it('el titular ve los cursos de su grupo además de los que da', async () => {
    const { svc } = armar([{ papel: 'TITULAR_GRUPO', nivel: null, grupoId: 'g7' }], ['c1']);
    expect(await svc.cursoIdsDeLectura('t1', 'u1')).toEqual(['c1', 'curso-de-g7']);
  });

  it('un papel con alcance no da permiso de escribir sobre cursos ajenos', async () => {
    const prisma = { docenteCurso: { findFirst: jest.fn().mockResolvedValue(null) } };
    const svc = new DocentesService(prisma as never);
    const docente = { id: 'u1', rol: 'DOCENTE', email: 'a@b.c', tenantId: 't1' } as never;
    expect(await svc.puedeConCurso('t1', 'curso-de-g7', docente)).toBe(false);
  });
});

describe('Lo que un papel con alcance NO da', () => {
  it('el coordinador ve el curso del nivel pero sin las notas ni la retroalimentación', async () => {
    const { LmsService } = await import('./lms.service');
    const prisma = { curso: { findFirst: jest.fn().mockResolvedValue({ id: 'c-nivel' }) } };
    const lms = new LmsService(prisma as never);
    await lms.curso('t1', 'c-nivel', { grupoIds: ['g1'], cursoIds: ['c-propio', 'c-nivel'], cursoIdsCalificables: ['c-propio'] });
    expect(prisma.curso.findFirst.mock.calls[0][0].include.tareas.include.entregas).toBe(false);
  });

  it('en el curso que sí da, ve las entregas', async () => {
    const { LmsService } = await import('./lms.service');
    const prisma = { curso: { findFirst: jest.fn().mockResolvedValue({ id: 'c-propio' }) } };
    const lms = new LmsService(prisma as never);
    await lms.curso('t1', 'c-propio', { grupoIds: ['g1'], cursoIds: ['c-propio'], cursoIdsCalificables: ['c-propio'] });
    expect(prisma.curso.findFirst.mock.calls[0][0].include.tareas.include.entregas).toBe(true);
  });

  it('terminar dos veces no reescribe la fecha de fin', async () => {
    const hasta = new Date('2026-11-01T00:00:00Z');
    const prisma = {
      asignacionDeAlcance: {
        findFirst: jest.fn().mockResolvedValue({ id: 'as1', hasta }),
        update: jest.fn(),
      },
    };
    const r = await new AlcancesService(prisma as never).terminar('t1', 'as1');
    expect(r).toMatchObject({ hasta });
    expect(prisma.asignacionDeAlcance.update).not.toHaveBeenCalled();
  });
});
