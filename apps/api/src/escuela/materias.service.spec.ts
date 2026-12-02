import { MateriasService } from './materias.service';
import { DocentesService } from './docentes.service';

describe('MateriasService', () => {
  const admin = {
    id: 'u1',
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
      materia: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'm1', ...data }),
        ),
      },
      curso: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: {
        findMany: jest.fn().mockResolvedValue([{ cursoId: 'c1' }]),
      },
      ...over,
    };
  }

  function svc(prisma: ReturnType<typeof prismaMock>) {
    return new MateriasService(prisma as never, new DocentesService(prisma as never));
  }

  it('listar filtra por tenant y reporta cursos sin materia', async () => {
    const prisma = prismaMock({
      materia: {
        findMany: jest.fn().mockResolvedValue([{ id: 'm1', nombre: 'Matemáticas', cursos: [] }]),
      },
      curso: { count: jest.fn().mockResolvedValue(3) },
    });
    const out = await svc(prisma).listar('t1', { quien: admin });
    expect(prisma.materia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(out.cursosSinMateria).toBe(3);
  });

  it('listar como DOCENTE recorta cursos a los vigentes', async () => {
    const prisma = prismaMock({
      materia: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'm1', nombre: 'Matemáticas', cursos: [{ id: 'c1' }] },
        ]),
      },
      curso: { count: jest.fn().mockResolvedValue(0) },
    });
    await svc(prisma).listar('t1', { quien: docente });
    expect(prisma.materia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          cursos: expect.objectContaining({ where: { id: { in: ['c1'] } } }),
        }),
      }),
    );
  });

  it('crear exige rol de gestión', async () => {
    const prisma = prismaMock();
    await expect(
      svc(prisma).crear('t1', { ...admin, rol: 'DOCENTE' }, { nombre: 'Historia' }),
    ).rejects.toThrow(/dirección|administración/i);
  });

  it('crear rechaza choque de clave normalizada', async () => {
    const prisma = prismaMock({
      materia: {
        findMany: jest.fn().mockResolvedValue([{ id: 'm0', nombre: 'Matematicas' }]),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    });
    await expect(svc(prisma).crear('t1', admin, { nombre: 'Matemáticas' })).rejects.toThrow(
      /misma materia/i,
    );
    expect(prisma.materia.create).not.toHaveBeenCalled();
  });
});
