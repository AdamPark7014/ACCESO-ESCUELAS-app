import { MateriasService } from './materias.service';

describe('MateriasService', () => {
  const admin = {
    id: 'u1',
    email: 'a@x.mx',
    rol: 'ADMIN' as const,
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
      ...over,
    };
  }

  it('listar filtra por tenant y reporta cursos sin materia', async () => {
    const prisma = prismaMock({
      materia: {
        findMany: jest.fn().mockResolvedValue([{ id: 'm1', nombre: 'Matemáticas' }]),
      },
      curso: { count: jest.fn().mockResolvedValue(3) },
    });
    const svc = new MateriasService(prisma as never);
    const out = await svc.listar('t1');
    expect(prisma.materia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(out.cursosSinMateria).toBe(3);
  });

  it('crear exige rol de gestión', async () => {
    const prisma = prismaMock();
    const svc = new MateriasService(prisma as never);
    await expect(
      svc.crear('t1', { ...admin, rol: 'DOCENTE' }, { nombre: 'Historia' }),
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
    const svc = new MateriasService(prisma as never);
    await expect(svc.crear('t1', admin, { nombre: 'Matemáticas' })).rejects.toThrow(
      /misma materia/i,
    );
    expect(prisma.materia.create).not.toHaveBeenCalled();
  });
});
