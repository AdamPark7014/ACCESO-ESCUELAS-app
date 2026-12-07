import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { AulaController } from './aula.controller';
import { DocentesService } from './docentes.service';
import { LmsService } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * Decisión de Adam, 05-12-2026 (d): los comentarios de una tarea son privados
 * entre el maestro, ese alumno y su familia. Se acabó el hilo público que leía
 * todo el grupo y mostraba el nombre de menores y de sus familias.
 */

const TAREA = { cursoId: 'c-1', abreEn: null, curso: { grupoId: 'g-1' } };

function montar(quien: Partial<UsuarioActual> & Pick<UsuarioActual, 'rol'>) {
  const prisma = {
    tarea: { findFirst: jest.fn().mockResolvedValue(TAREA) },
    alumno: {
      // `alcanceDe` del tutor: sus hijos; `alumnoDelPrivado` de staff: el alumno del grupo.
      findMany: jest.fn().mockResolvedValue([{ id: 'hijo-1' }]),
      findFirst: jest.fn().mockResolvedValue({ id: 'al-9', grupoId: 'g-1' }),
    },
    // Bloque 3: las clases de los hijos (y del alumno) salen de sus inscripciones.
    inscripcionSeccion: { findMany: jest.fn().mockResolvedValue([{ cursoId: 'c-1' }]) },
    comentarioTarea: { findMany: jest.fn().mockResolvedValue([]) },
    comentarioPrivado: { findMany: jest.fn().mockResolvedValue([]) },
    docenteCurso: {
      findFirst: jest.fn().mockResolvedValue({ id: 'dc-1' }),
      findMany: jest.fn().mockResolvedValue([{ cursoId: 'c-1' }]),
    },
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    curso: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
  };
  const lms = new LmsService(prisma as never);
  const familia = new PortalFamiliaService(null as never, null as never, null as never);
  jest.spyOn(familia, 'resolverTutorId').mockReturnValue('tut-1');
  jest.spyOn(lms, 'gruposDelTutor').mockResolvedValue(['g-1']);
  const clase = { privados: jest.fn().mockResolvedValue([]), comentarPrivado: jest.fn() };
  const ctrl = new AulaController(
    lms,
    prisma as never,
    familia,
    new DocentesService(prisma as never),
    clase as never,
  );
  const usuario = { id: 'u-x', email: 'x@y.mx', tenantId: 't1', tutorId: null, ...quien } as UsuarioActual;
  return { prisma, lms, ctrl, clase, usuario };
}

describe('hilo público de la tarea (d)', () => {
  it('la familia y el alumno reciben 403 y ni se consulta el hilo', async () => {
    for (const quien of [
      { rol: 'TUTOR' as const, tutorId: 'tut-1' },
      { rol: 'ALUMNO' as const, alumnoId: 'al-1' },
    ]) {
      const { prisma, ctrl, usuario } = montar(quien);
      await expect(ctrl.comentarios('t1', 'ta-1', usuario)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(ctrl.comentarios('t1', 'ta-1', usuario)).rejects.toThrow(/Mensajes privados/);
      expect(prisma.comentarioTarea.findMany).not.toHaveBeenCalled();
    }
  });

  it('el maestro que da el curso lee los comentarios anteriores, con autor', async () => {
    const { prisma, ctrl, usuario } = montar({ rol: 'DOCENTE' });
    await ctrl.comentarios('t1', 'ta-1', usuario);
    const inc = prisma.comentarioTarea.findMany.mock.calls[0][0].include;
    expect(inc.autorUsuario.select.email).toBe(true);
  });

  it('nadie escribe ya ahí: ni familia, ni alumno, ni maestro, ni dirección', () => {
    const { ctrl } = montar({ rol: 'DOCENTE' });
    expect(() => ctrl.comentar()).toThrow(ForbiddenException);
  });

  it('el detalle del curso NO trae los comentarios a la familia ni al alumno, y sigue trayendo `comentarios: []`', async () => {
    for (const quien of [
      { rol: 'TUTOR' as const, tutorId: 'tut-1' },
      { rol: 'ALUMNO' as const, alumnoId: 'al-1' },
    ]) {
      const { prisma, ctrl, usuario } = montar(quien);
      prisma.alumno.findFirst.mockResolvedValue({ grupoId: 'g-1' });
      prisma.curso.findFirst.mockResolvedValue({
        id: 'c-1',
        tareas: [{ id: 'ta-1', titulo: 'T', entregas: [] }],
      });
      const curso = (await ctrl.curso('t1', 'c-1', usuario)) as { tareas: Array<{ comentarios: unknown[] }> };
      const include = prisma.curso.findFirst.mock.calls[0][0].include;
      expect(include.tareas.include.comentarios).toBe(false);
      expect(curso.tareas[0]!.comentarios).toEqual([]);
    }
  });

  it('el detalle del curso para el personal sí trae los comentarios anteriores', async () => {
    const { prisma, ctrl, usuario } = montar({ rol: 'DOCENTE' });
    prisma.curso.findFirst.mockResolvedValue({ id: 'c-1', tareas: [] });
    await ctrl.curso('t1', 'c-1', usuario);
    const include = prisma.curso.findFirst.mock.calls[0][0].include;
    expect(include.tareas.include.comentarios).toEqual({ orderBy: { creadoEn: 'asc' } });
  });

  it('la lista de cursos no cuenta comentarios ni entregas para la familia (y no manda un select vacío, que Prisma rechaza)', async () => {
    const { prisma, ctrl, usuario } = montar({ rol: 'TUTOR', tutorId: 'tut-1' });
    await ctrl.cursos('t1', usuario);
    const inc = prisma.curso.findMany.mock.calls[0][0].include;
    expect(inc.tareas.include).not.toHaveProperty('_count');
  });

  it('la lista de cursos sí los cuenta para el personal', async () => {
    const { prisma, ctrl, usuario } = montar({ rol: 'DOCENTE' });
    await ctrl.cursos('t1', usuario);
    // El alcance del maestro también consulta cursos: la lista del aula es la última consulta.
    const inc = prisma.curso.findMany.mock.calls.at(-1)![0].include;
    expect(inc.tareas.include._count).toEqual({ select: { entregas: true, comentarios: true } });
  });
});

describe('conversación privada de la tarea (d)', () => {
  it('una familia lee la conversación de su hijo', async () => {
    const { ctrl, clase, usuario } = montar({ rol: 'TUTOR', tutorId: 'tut-1' });
    await ctrl.privados('t1', 'ta-1', usuario, 'hijo-1');
    expect(clase.privados).toHaveBeenCalledWith('t1', 'ta-1', 'hijo-1');
  });

  it('una familia NO lee la conversación del hijo de otra familia', async () => {
    const { ctrl, clase, usuario } = montar({ rol: 'TUTOR', tutorId: 'tut-1' });
    await expect(ctrl.privados('t1', 'ta-1', usuario, 'hijo-de-otra-familia')).rejects.toThrow(
      /no es de tu familia/i,
    );
    expect(clase.privados).not.toHaveBeenCalled();
  });

  it('una familia tampoco escribe en la conversación de otro niño', async () => {
    const { ctrl, clase, usuario } = montar({ rol: 'TUTOR', tutorId: 'tut-1' });
    await expect(
      ctrl.comentarPrivado('t1', 'ta-1', usuario, { alumnoId: 'hijo-de-otra-familia', cuerpo: 'hola' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(clase.comentarPrivado).not.toHaveBeenCalled();
  });

  it('el alumno solo ve la suya: lo que pida en ?alumnoId no cuenta', async () => {
    const { ctrl, clase, usuario } = montar({ rol: 'ALUMNO', alumnoId: 'al-1' });
    await ctrl.privados('t1', 'ta-1', usuario, 'al-de-un-companero');
    expect(clase.privados).toHaveBeenCalledWith('t1', 'ta-1', 'al-1');
  });

  it('el maestro que da el curso lee la de un alumno de su grupo; el que no lo da, no', async () => {
    const { ctrl, clase, usuario } = montar({ rol: 'DOCENTE' });
    await ctrl.privados('t1', 'ta-1', usuario, 'al-9');
    expect(clase.privados).toHaveBeenCalledWith('t1', 'ta-1', 'al-9');

    const ajeno = montar({ rol: 'DOCENTE' });
    ajeno.prisma.docenteCurso.findFirst.mockResolvedValue(null);
    await expect(ajeno.ctrl.privados('t1', 'ta-1', ajeno.usuario, 'al-9')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(ajeno.clase.privados).not.toHaveBeenCalled();
  });
});
