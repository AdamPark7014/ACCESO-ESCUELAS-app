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
      // Bloque 3: la matrícula de cada curso son sus inscritos activos.
      inscripcionSeccion: {
        groupBy: jest.fn().mockResolvedValue([
          { cursoId: 'c1', _count: { _all: 20 } },
          { cursoId: 'c2', _count: { _all: 18 } },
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
    expect(prisma.inscripcionSeccion.groupBy.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      cursoId: { in: ['c1', 'c2'] },
      estado: 'INSCRITO',
      alumno: { activo: true },
    });
  });

  it('la cola es «entregó y sigue sin nota»', async () => {
    const prisma = prismaMock();
    await new DocentesService(prisma as never).miBandeja('t1', docente as never);
    expect(prisma.entrega.groupBy.mock.calls[0][0].where).toEqual({
      tareaId: { in: ['t-a', 't-b'] },
      calificacion: null,
      calificacionBorrador: null,
      exenta: false,
      creadaPorExencion: false,
    });
  });

  /**
   * A-20 — «Por calificar» mentía: contaba toda entrega con `calificacion:
   * null`, también las exentas, las filas que existen solo porque se exentó
   * a alguien y las que el maestro ya calificó en borrador. Aquí el groupBy
   * simulado APLICA el `where` que manda el servicio a filas de verdad, así que
   * la prueba falla si el filtro deja de excluirlas (no solo si cambia de forma).
   */
  describe('A-20: «Por calificar» solo cuenta lo que el maestro todavía tiene que revisar', () => {
    type Entrega = {
      tareaId: string;
      calificacion: number | null;
      calificacionBorrador: number | null;
      exenta: boolean;
      creadaPorExencion: boolean;
    };
    const fila = (o: Partial<Entrega> = {}): Entrega => ({
      tareaId: 't-a',
      calificacion: null,
      calificacionBorrador: null,
      exenta: false,
      creadaPorExencion: false,
      ...o,
    });

    /** Evalúa el subconjunto de `where` que usa el servicio: igualdad, `null` y `{ in }`. */
    function coincide(where: Record<string, unknown>, e: Record<string, unknown>): boolean {
      return Object.entries(where).every(([campo, esperado]) => {
        if (esperado !== null && typeof esperado === 'object' && 'in' in (esperado as object)) {
          return ((esperado as { in: unknown[] }).in).includes(e[campo]);
        }
        return e[campo] === esperado;
      });
    }

    async function porCalificar(entregas: Entrega[]) {
      const prisma = prismaMock();
      prisma.entrega.groupBy.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => {
        const n = entregas.filter((e) => coincide(where, e as never)).length;
        return n > 0 ? [{ tareaId: 't-a', _count: { _all: n } }] : [];
      });
      const r = await new DocentesService(prisma as never).miBandeja('t1', docente as never);
      return r.tareas.find((t) => t.id === 't-a')!.porCalificar;
    }

    it('una entrega entregada y sin nota cuenta', async () => {
      expect(await porCalificar([fila(), fila()])).toBe(2);
    });

    it('una ya calificada no cuenta', async () => {
      expect(await porCalificar([fila({ calificacion: 8 }), fila()])).toBe(1);
    });

    it('una exenta no cuenta', async () => {
      expect(await porCalificar([fila({ exenta: true }), fila()])).toBe(1);
    });

    it('la fila que existe solo porque se exentó (nunca entregó) no cuenta', async () => {
      expect(await porCalificar([fila({ exenta: true, creadaPorExencion: true }), fila({ creadaPorExencion: true }), fila()])).toBe(1);
    });

    it('la que ya tiene nota en borrador no cuenta: ya la calificó, solo falta publicar', async () => {
      expect(await porCalificar([fila({ calificacionBorrador: 7 }), fila()])).toBe(1);
    });

    it('con todo mezclado, la cuenta es solo de las pendientes de verdad', async () => {
      const n = await porCalificar([
        fila(),
        fila({ calificacion: 10 }),
        fila({ exenta: true }),
        fila({ creadaPorExencion: true }),
        fila({ calificacionBorrador: 6 }),
        fila(),
      ]);
      expect(n).toBe(2);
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
