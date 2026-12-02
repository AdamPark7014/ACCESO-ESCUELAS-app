import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { LibroService } from './libro.service';

/** LIBRO — libro de calificaciones ponderado. */

const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'd@x.mx', tenantId: 't1' } as UsuarioActual;
const AHORA = new Date('2026-12-02T16:00:00Z');

function armar(puede = true) {
  const prisma = {
    curso: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c-1', grupoId: 'g-1', grupo: { cicloId: 'ci-1' } }),
    },
    categoriaEvaluacion: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'cat-n', ...data })),
      update: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    periodoEvaluacion: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'p-1',
        nombre: '2.º periodo',
        inicia: new Date('2026-11-01T00:00:00Z'),
        termina: new Date('2026-12-20T00:00:00Z'),
      }),
    },
    tarea: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(), update: jest.fn() },
    alumno: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    entrega: { upsert: jest.fn() },
  };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(puede) };
  return { prisma, docentes, svc: new LibroService(prisma as never, docentes as never) };
}

describe('LibroService', () => {
  it('un docente de otro curso no ve el libro', async () => {
    const { svc } = armar(false);
    await expect(svc.libro('t1', 'c-1', docente)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('busca el curso dentro del plantel', async () => {
    const { prisma, svc } = armar();
    prisma.curso.findFirst.mockResolvedValue(null);
    await expect(svc.libro('t-otro', 'c-1', docente)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.curso.findFirst.mock.calls[0][0].where).toEqual({ id: 'c-1', tenantId: 't-otro' });
  });

  it('no deja que los pesos pasen de 100', async () => {
    const { prisma, svc } = armar();
    prisma.categoriaEvaluacion.findMany.mockResolvedValue([{ peso: 70 }]);
    await expect(svc.guardarCategoria('t1', 'c-1', docente, { nombre: 'Exámenes', peso: 40 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('el libro sugiere la calificación del periodo con las categorías', async () => {
    const { prisma, svc } = armar();
    prisma.categoriaEvaluacion.findMany.mockResolvedValue([
      { id: 'tar', nombre: 'Tareas', peso: 40 },
      { id: 'exa', nombre: 'Exámenes', peso: 60 },
    ]);
    prisma.tarea.findMany.mockResolvedValue([
      { id: 't1', titulo: 'T1', venceEn: new Date('2026-11-10'), puntos: null, categoriaId: 'tar', entregas: [{ alumnoId: 'al-1', calificacion: 90, exenta: false }], excepciones: [] },
      { id: 'e1', titulo: 'Examen', venceEn: new Date('2026-11-20'), puntos: null, categoriaId: 'exa', entregas: [{ alumnoId: 'al-1', calificacion: 70, exenta: false }], excepciones: [] },
    ]);
    prisma.alumno.findMany.mockResolvedValue([{ id: 'al-1', persona: { nombre: 'Sofía' } }]);
    const r = await svc.libro('t1', 'c-1', docente, undefined, AHORA);
    expect(r.alumnos[0].sugerida).toBe(78);
    expect(r.periodo?.nombre).toBe('2.º periodo');
    // Por día del colegio: incluye el último día completo y las tareas sin fecha.
    const where = prisma.tarea.findMany.mock.calls[0][0].where;
    expect(where.OR[0].venceEn.lt).toEqual(new Date('2026-12-21T06:00:00Z'));
    expect(where.OR[1]).toEqual({ venceEn: null });
  });

  it('no exenta a un alumno que no es del curso', async () => {
    const { prisma, svc } = armar();
    prisma.tarea.findFirst.mockResolvedValue({ id: 't1', cursoId: 'c-1', curso: { grupoId: 'g-1' } });
    prisma.alumno.findFirst.mockResolvedValue(null);
    await expect(svc.exentar('t1', 't1', 'al-otro', true, docente)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.entrega.upsert).not.toHaveBeenCalled();
  });

  it('un examen del último día a las 23:59 de Puebla es de ese periodo', async () => {
    const { filtroDePeriodo } = await import('./libro.service');
    const f = filtroDePeriodo({
      inicia: new Date('2026-11-01T00:00:00Z'),
      termina: new Date('2026-11-30T00:00:00Z'),
    }) as { OR: Array<{ venceEn: { gte: Date; lt: Date } }> };
    const examen = new Date('2026-12-01T05:59:00Z'); // 30-nov 23:59 en Puebla
    expect(examen >= f.OR[0].venceEn.gte && examen < f.OR[0].venceEn.lt).toBe(true);
  });

  it('no borra una categoría con tareas dentro', async () => {
    const { prisma, svc } = armar();
    (prisma.tarea as Record<string, unknown>).count = jest.fn().mockResolvedValue(3);
    await expect(svc.borrarCategoria('t1', 'c-1', 'cat-1', docente)).rejects.toThrow('3 tarea');
    expect(prisma.categoriaEvaluacion.deleteMany).not.toHaveBeenCalled();
  });

  it('des-exentar quita la fila que solo existía por la exención', async () => {
    const { prisma, svc } = armar();
    prisma.tarea.findFirst.mockResolvedValue({ id: 't1', cursoId: 'c-1', curso: { grupoId: 'g-1' } });
    prisma.alumno.findFirst.mockResolvedValue({ id: 'al-1' });
    const extra = prisma as unknown as Record<string, any>;
    extra.entrega.findUnique = jest.fn().mockResolvedValue({ id: 'e-1', creadaPorExencion: true, calificacion: null });
    extra.entrega.delete = jest.fn();
    extra.intentoEntrega = { count: jest.fn().mockResolvedValue(0) };
    await svc.exentar('t1', 't1', 'al-1', false, docente);
    expect(extra.entrega.delete).toHaveBeenCalledWith({ where: { id: 'e-1' } });
  });

  it('una categoría de otro curso no se asigna a la tarea', async () => {
    const { prisma, svc } = armar();
    prisma.tarea.findFirst.mockResolvedValue({ id: 't1', cursoId: 'c-1' });
    prisma.categoriaEvaluacion.findFirst.mockResolvedValue(null);
    await expect(svc.asignarCategoria('t1', 't1', 'cat-ajena', docente)).rejects.toBeInstanceOf(BadRequestException);
  });
});
