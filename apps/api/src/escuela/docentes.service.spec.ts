import { DocentesService } from './docentes.service';

describe('DocentesService', () => {
  const admin = {
    id: 'u-admin',
    email: 'a@x.mx',
    rol: 'ADMIN' as const,
    tenantId: 't1',
  };
  const docente = {
    id: 'u-doc',
    email: 'd@x.mx',
    rol: 'DOCENTE' as const,
    tenantId: 't1',
  };

  function prismaMock(over: Record<string, unknown> = {}) {
    return {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: {
        findMany: jest.fn().mockResolvedValue([{ cursoId: 'c1' }, { cursoId: 'c1' }]),
        findFirst: jest.fn().mockResolvedValue({ id: 'dc1' }),
      },
      curso: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c1', tenantId: 't1' }),
        findMany: jest.fn().mockResolvedValue([{ grupoId: 'g1' }]),
      },
      ...over,
    };
  }

  it('cursoIdsVigentes deduplica y filtra por vigencia en SQL', async () => {
    const prisma = prismaMock();
    const svc = new DocentesService(prisma as never);
    const ids = await svc.cursoIdsVigentes('t1', 'u-doc', new Date('2026-09-06T12:00:00Z'));
    expect(ids).toEqual(['c1']);
    expect(prisma.docenteCurso.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          usuarioId: 'u-doc',
          desde: { lte: expect.any(Date) },
        }),
      }),
    );
  });

  it('puedeConCurso: staff de plantel siempre; docente solo si vigente', async () => {
    const prisma = prismaMock();
    const svc = new DocentesService(prisma as never);
    expect(await svc.puedeConCurso('t1', 'c1', admin)).toBe(true);
    expect(await svc.puedeConCurso('t1', 'c1', docente)).toBe(true);

    (prisma.docenteCurso.findFirst as jest.Mock).mockResolvedValueOnce(null);
    expect(await svc.puedeConCurso('t1', 'c-ajeno', docente)).toBe(false);
  });

  it('puedeConCurso: dirección no toca un curso de otro colegio aunque tenga su id', async () => {
    const prisma = prismaMock();
    (prisma.curso.findFirst as jest.Mock).mockResolvedValueOnce(null);
    const svc = new DocentesService(prisma as never);
    expect(await svc.puedeConCurso('t1', 'curso-de-otro-colegio', admin)).toBe(false);
    expect(prisma.curso.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'curso-de-otro-colegio', tenantId: 't1' } }),
    );
  });

  it('listarDeCurso niega a un DOCENTE sin asignación vigente', async () => {
    const prisma = prismaMock({
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: {
        findMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const svc = new DocentesService(prisma as never);
    await expect(svc.listarDeCurso('t1', 'c1', docente)).rejects.toThrow(/acceso/i);
  });
});
