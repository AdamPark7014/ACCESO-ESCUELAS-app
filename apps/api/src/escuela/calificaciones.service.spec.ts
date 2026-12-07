import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { CalificacionesService } from './calificaciones.service';
import { DocentesService } from './docentes.service';
import { PeriodosService } from './periodos.service';

describe('CalificacionesService (tutor)', () => {
  function armarServicio(prisma: Record<string, any>) {
    // S3-ACADEMICO — los tres comparten el mismo prisma simulado.
    return new CalificacionesService(
      prisma as any,
      new DocentesService(prisma as any),
      new PeriodosService(prisma as any),
    );
  }

  const tutor: any = {
    id: 'u-tutor',
    email: 'tutor@x.com',
    rol: 'TUTOR',
    tenantId: 't1',
  };

  it('oculta boletas no publicadas al listar como TUTOR', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 'b-pub', publicada: true, periodo: 'P1' },
    ]);
    const svc = armarServicio({
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ tutorId: 'tut1' }),
      },
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
      },
      boleta: { findMany },
    });

    const lista = await svc.listarBoletas('t1', tutor);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          publicada: true,
          alumnoId: { in: ['a1'] },
        }),
      }),
    );
    expect(lista.every((b: any) => b.publicada)).toBe(true);
  });

  it('niega boleta de un alumno que no es hijo del tutor', async () => {
    const svc = armarServicio({
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ tutorId: 'tut1' }),
      },
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
      },
      boleta: { findMany: jest.fn() },
    });

    await expect(svc.listarBoletas('t1', tutor, 'a-ajeno')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('niega lectura de calificaciones a OPERADOR en servicio', async () => {
    const operador: any = {
      id: 'u-op',
      email: 'op@x.com',
      rol: 'OPERADOR',
      tenantId: 't1',
    };
    const svc = armarServicio({
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'a1', grupoId: 'g1' }),
      },
      calificacion: { findMany: jest.fn() },
    });

    await expect(svc.listarPorAlumno('t1', 'a1', operador)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('A-01: publicarBoleta avisa a la familia de cada boleta con materias; la vacía no', async () => {
    const admin: any = { id: 'u-admin', email: 'a@x.com', rol: 'ADMIN', tenantId: 't1' };
    const prisma: Record<string, any> = {
      cicloEscolar: { findFirst: jest.fn().mockResolvedValue({ id: 'ciclo1' }) },
      alumno: { findMany: jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]) },
      calificacion: {
        // a1 tiene una materia capturada; a2, ninguna: su boleta sale vacía.
        findMany: jest.fn().mockImplementation(async ({ where }) =>
          where.alumnoId === 'a1'
            ? [{ cursoId: 'c1', valor: 9, comentario: '', curso: { nombre: 'Historia' } }]
            : [],
        ),
      },
      boleta: {
        upsert: jest.fn().mockImplementation(async ({ create }) => ({ id: `b-${create.alumnoId}`, ...create })),
      },
      periodoEvaluacion: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue(null) },
    };
    const avisos = { boletasPublicadas: jest.fn().mockResolvedValue({ encolados: 1, duplicados: 0 }) };
    const svc = new CalificacionesService(
      prisma as any,
      new DocentesService(prisma as any),
      new PeriodosService(prisma as any),
      avisos as any,
    );

    const r = await svc.publicarBoleta('t1', 'ciclo1', 'Bimestre 1', admin);

    expect(r.total).toBe(2);
    expect(avisos.boletasPublicadas).toHaveBeenCalledTimes(1);
    expect(avisos.boletasPublicadas).toHaveBeenCalledWith('t1', [
      { id: 'b-a1', alumnoId: 'a1', periodo: 'Bimestre 1' },
    ]);
  });

  it('publicarBoleta arma snapshot con cursoNombre y valor', async () => {
    const admin: any = {
      id: 'u-admin',
      email: 'a@x.com',
      rol: 'ADMIN',
      tenantId: 't1',
    };
    const upsert = jest.fn().mockImplementation(async ({ create }) => ({
      id: 'b1',
      ...create,
    }));
    const svc = armarServicio({
      cicloEscolar: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ciclo1' }),
      },
      alumno: {
        findMany: jest.fn().mockResolvedValue([{ id: 'a1' }]),
      },
      calificacion: {
        findMany: jest.fn().mockResolvedValue([
          {
            cursoId: 'c1',
            valor: 9,
            comentario: '',
            curso: { nombre: 'Historia' },
          },
        ]),
      },
      boleta: { upsert },
      // S3-ACADEMICO — sin catálogo de periodos, publicar sigue funcionando:
      // exigirlo dejaría a un colegio sin migrar sin poder sacar boletas.
      periodoEvaluacion: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });

    const r = await svc.publicarBoleta('t1', 'ciclo1', 'P1', admin);

    expect(r.total).toBe(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          publicada: true,
          snapshot: [
            expect.objectContaining({
              cursoNombre: 'Historia',
              valor: 9,
            }),
          ],
        }),
      }),
    );
    // El promedio ya no lo teclea nadie: sale de lo capturado.
    expect(r.boletas[0]?.promedio).toBe(9);
  });
});

// ══════════════════════════════════════════════════════════════════════════
// S3-ACADEMICO
// ══════════════════════════════════════════════════════════════════════════

describe('CalificacionesService: vigencia del docente al capturar', () => {
  const docente: any = { id: 'u-doc', email: 'd@x.com', rol: 'DOCENTE', tenantId: 't1' };

  function armar(vigente: unknown) {
    const prisma: Record<string, any> = {
      curso: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'c1',
          tenantId: 't1',
          // El campo viejo lo sigue apuntando a él: si la decisión mirara
          // aquí, la suplente vencida seguiría capturando.
          docenteUsuarioId: 'u-doc',
          grupo: { cicloId: 'ciclo1' },
        }),
      },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: { findFirst: jest.fn().mockResolvedValue(vigente) },
      alumno: { findFirst: jest.fn().mockResolvedValue({ id: 'a1' }) },
      periodoEvaluacion: {
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn().mockResolvedValue({
          id: 'p1',
          nombre: '2026-T1',
          cerradoEn: null,
        }),
      },
      calificacion: {
        upsert: jest.fn().mockImplementation(async ({ create }) => ({ id: 'k1', ...create })),
      },
    };
    return {
      prisma,
      svc: new CalificacionesService(
        prisma as any,
        new DocentesService(prisma as any),
        new PeriodosService(prisma as any),
      ),
    };
  }

  const datos = {
    alumnoId: 'a1',
    cursoId: 'c1',
    periodo: '2026-T1',
    valor: 88,
  };

  it('deja capturar al docente con asignación vigente', async () => {
    const { svc, prisma } = armar({ id: 'dc1' });

    const r: any = await svc.upsert('t1', docente, datos);

    expect(r.valor).toBe(88);
    expect(r.aprobatoria).toBe(true);
    // La decisión se toma con DocenteCurso, no con Curso.docenteUsuarioId.
    const where = prisma.docenteCurso.findFirst.mock.calls[0][0].where;
    expect(where.cursoId).toBe('c1');
    expect(where.usuarioId).toBe('u-doc');
    expect(where.OR).toEqual([{ hasta: null }, { hasta: { gt: expect.any(Date) } }]);
  });

  it('la suplente con `hasta` vencido ya no captura, aunque siga en Curso.docenteUsuarioId', async () => {
    const { svc, prisma } = armar(null);

    await expect(svc.upsert('t1', docente, datos)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.calificacion.upsert).not.toHaveBeenCalled();
  });

  it('un periodo cerrado no acepta calificaciones', async () => {
    const { svc, prisma } = armar({ id: 'dc1' });
    prisma.periodoEvaluacion.findFirst.mockResolvedValue({
      id: 'p1',
      nombre: '2026-T1',
      cerradoEn: new Date('2027-01-15T00:00:00.000Z'),
    });

    await expect(svc.upsert('t1', docente, datos)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.calificacion.upsert).not.toHaveBeenCalled();
  });

  it('una cadena que no está en el catálogo se rechaza', async () => {
    const { svc, prisma } = armar({ id: 'dc1' });
    prisma.periodoEvaluacion.findFirst.mockResolvedValue(null);

    await expect(
      svc.upsert('t1', docente, { ...datos, periodo: '2do bimestre' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin catálogo todavía, la captura pasa pero avisa', async () => {
    const { svc } = armar({ id: 'dc1' });
    const { svc: sinCatalogo, prisma } = armar({ id: 'dc1' });
    prisma.periodoEvaluacion.count.mockResolvedValue(0);
    void svc;

    const r: any = await sinCatalogo.upsert('t1', docente, datos);

    expect(r.aviso).toContain('catálogo');
  });

  it('un valor fuera de la escala del colegio se rechaza', async () => {
    const { svc, prisma } = armar({ id: 'dc1' });

    await expect(svc.upsert('t1', docente, { ...datos, valor: 250 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.calificacion.upsert).not.toHaveBeenCalled();
  });
});

describe('CalificacionesService: lectura acotada al docente', () => {
  const docente: any = { id: 'u-doc', email: 'd@x.com', rol: 'DOCENTE', tenantId: 't1' };

  function armar(grupoIds: string[]) {
    const prisma: Record<string, any> = {
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'a1', grupoId: 'g1' }),
        // Bloque 3: los grupos que da el docente también incluyen los de sus inscritos (secciones abiertas).
        findMany: jest.fn().mockResolvedValue([]),
      },
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      docenteCurso: {
        findMany: jest.fn().mockResolvedValue([{ cursoId: 'c1' }]),
      },
      curso: {
        findMany: jest.fn().mockResolvedValue(grupoIds.map((g) => ({ grupoId: g }))),
      },
      calificacion: { findMany: jest.fn().mockResolvedValue([]) },
      periodoEvaluacion: { count: jest.fn(), findFirst: jest.fn() },
    };
    return {
      prisma,
      svc: new CalificacionesService(
        prisma as any,
        new DocentesService(prisma as any),
        new PeriodosService(prisma as any),
      ),
    };
  }

  it('listarPorAlumno niega alumno fuera de los grupos del docente', async () => {
    const { svc } = armar(['g-otro']);
    await expect(svc.listarPorAlumno('t1', 'a1', docente)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('listarPorAlumno permite alumno en grupo vigente', async () => {
    const { svc, prisma } = armar(['g1']);
    await svc.listarPorAlumno('t1', 'a1', docente);
    expect(prisma.calificacion.findMany).toHaveBeenCalled();
  });
});
