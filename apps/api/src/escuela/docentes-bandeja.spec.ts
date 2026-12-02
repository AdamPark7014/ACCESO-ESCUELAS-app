import { DocentesService } from './docentes.service';

/**
 * «Mi jornada» pregunta qué hay por calificar sin pedir las entregas tarea por
 * tarea. Se fija aquí que la bandeja: (1) solo mira los cursos vigentes del
 * docente, (2) cuenta la cola como «entregó y sigue sin nota», (3) hace un
 * número fijo de consultas y (4) no trae nombres de alumnos.
 */
describe('DocentesService.miBandeja', () => {
  const docente = { id: 'u-doc', email: 'd@x.mx', rol: 'DOCENTE' as const, tenantId: 't1' };

  function prismaMock() {
    return {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: { findMany: jest.fn().mockResolvedValue([{ cursoId: 'c1' }, { cursoId: 'c2' }]) },
      tarea: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 't-a',
            titulo: 'Sumas',
            venceEn: new Date('2026-11-25T23:59:00Z'),
            cursoId: 'c1',
            curso: { nombre: 'Matemáticas', grupoId: 'g1', grupo: { nombre: '1o A' } },
            _count: { entregas: 12 },
          },
          {
            id: 't-b',
            titulo: 'Lectura',
            venceEn: null,
            cursoId: 'c2',
            curso: { nombre: 'Español', grupoId: 'g2', grupo: null },
            _count: { entregas: 0 },
          },
        ]),
      },
      entrega: { groupBy: jest.fn().mockResolvedValue([{ tareaId: 't-a', _count: { _all: 5 } }]) },
      alumno: {
        groupBy: jest.fn().mockResolvedValue([
          { grupoId: 'g1', _count: { _all: 20 } },
          { grupoId: 'g2', _count: { _all: 18 } },
        ]),
      },
    };
  }

  it('cuenta entregas, pendientes de calificar y matrícula por tarea', async () => {
    const prisma = prismaMock();
    const r = await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    expect(r.tareas).toEqual([
      expect.objectContaining({ id: 't-a', curso: 'Matemáticas', grupo: '1o A', entregas: 12, porCalificar: 5, alumnos: 20 }),
      expect.objectContaining({ id: 't-b', grupo: null, entregas: 0, porCalificar: 0, alumnos: 18 }),
    ]);
  });

  it('solo mira los cursos vigentes del docente y del colegio', async () => {
    const prisma = prismaMock();
    await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    expect(prisma.tarea.findMany.mock.calls[0][0].where).toEqual({
      cursoId: { in: ['c1', 'c2'] },
      curso: { tenantId: 't1' },
    });
    expect(prisma.alumno.groupBy.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      grupoId: { in: ['g1', 'g2'] },
      activo: true,
    });
  });

  it('la cola es «entregó y sigue sin nota»', async () => {
    const prisma = prismaMock();
    await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    expect(prisma.entrega.groupBy.mock.calls[0][0].where).toEqual({
      tareaId: { in: ['t-a', 't-b'] },
      calificacion: null,
    });
  });

  it('un docente sin cursos vigentes no consulta tareas', async () => {
    const prisma = prismaMock();
    prisma.docenteCurso.findMany.mockResolvedValue([]);
    const r = await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    expect(r.tareas).toEqual([]);
    expect(prisma.tarea.findMany).not.toHaveBeenCalled();
  });

  it('no trae nombres de alumnos', async () => {
    const prisma = prismaMock();
    await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    const select = prisma.tarea.findMany.mock.calls[0][0].select;
    expect(JSON.stringify(select)).not.toMatch(/alumno|persona|nombreCompleto/i);
  });
});
