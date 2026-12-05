import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import { AlertasAccesoService } from './orquestacion/alertas-acceso.service';
import { AulaController } from './aula.controller';
import { DocentesService } from './docentes.service';
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';
import { HorarioService } from './horario.service';
import { MateriasService } from './materias.service';
import { ProgramasService } from './programas.controller';

/**
 * Decisión de Adam, 05-12-2026 (a): cada dirección ve y TOCA solo su nivel o su carrera. La primera revisión fría
 * cerró las lecturas y varias escrituras; la segunda encontró las que quedaban (crear curso, materia de un curso,
 * asignar docentes, horario, carreras y alertas de acceso). Aquí se prueba que cada una pide el alcance.
 */

const DIRECTOR = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR' as const, tenantId: 't1' };
const RECTOR = { ...DIRECTOR, id: 'u-rec', rolReal: 'RECTOR' as const };
const ADMIN = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN' as const, tenantId: 't1' };

const CARRERA_ISC = [{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }];
const NIVEL_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];

const GRUPO_ISC = { nivel: 'UNIVERSIDAD', programaId: 'prog-isc' };
const GRUPO_LIC = { nivel: 'UNIVERSIDAD', programaId: 'prog-lic' };

/** `curso.findFirst` responde según se pida: el curso entero (exigirCurso) o su grupo (el alcance). */
function cursoEn(grupo: { nivel: string; programaId: string | null }) {
  return jest.fn().mockImplementation((args: { select?: unknown }) =>
    Promise.resolve(args?.select ? { grupo } : { id: 'c1', tenantId: 't1', grupoId: 'g1' }),
  );
}

async function error(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
}

describe('docentes por curso: solo en cursos de su carrera', () => {
  function armar(grupo: typeof GRUPO_ISC) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      curso: { findFirst: cursoEn(grupo) },
      usuario: { findFirst: jest.fn().mockResolvedValue(null) },
      docenteCurso: {
        findFirst: jest.fn().mockResolvedValue({ id: 'a1', cursoId: 'c1', desde: new Date('2026-01-01'), hasta: null }),
      },
    };
    return { prisma, svc: new DocentesService(prisma as never) };
  }

  it('asignar, actualizar y terminar en un curso de otra carrera dan 403 y no tocan nada', async () => {
    const { prisma, svc } = armar(GRUPO_LIC);
    expect(await error(svc.asignar('t1', 'c1', DIRECTOR, { usuarioId: 'u-doc' }))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.actualizar('t1', 'a1', DIRECTOR, { papel: 'TITULAR' }))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.terminar('t1', 'a1', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.usuario.findFirst).not.toHaveBeenCalled();
  });

  it('en un curso de SU carrera la puerta del alcance deja pasar (falla después, por otra razón)', async () => {
    const { svc } = armar(GRUPO_ISC);
    expect(await error(svc.asignar('t1', 'c1', DIRECTOR, { usuarioId: 'u-doc' }))).toBeInstanceOf(NotFoundException);
  });

  it('administración y rectoría no se recortan', async () => {
    for (const quien of [ADMIN, RECTOR]) {
      const { prisma, svc } = armar(GRUPO_LIC);
      expect(await error(svc.asignar('t1', 'c1', quien, { usuarioId: 'u-doc' }))).toBeInstanceOf(NotFoundException);
      expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
    }
  });
});

describe('materia de un curso: solo en cursos de su carrera', () => {
  it('enlazar un curso de otra carrera da 403 y no escribe', async () => {
    const update = jest.fn();
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      curso: { findFirst: cursoEn(GRUPO_LIC), update },
    };
    const svc = new MateriasService(prisma as never, {} as never);
    expect(await error(svc.enlazarCurso('t1', 'c1', DIRECTOR, null))).toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it('en un curso de su carrera sí escribe', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'c1' });
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      curso: { findFirst: cursoEn(GRUPO_ISC), update },
    };
    const svc = new MateriasService(prisma as never, {} as never);
    await svc.enlazarCurso('t1', 'c1', DIRECTOR, null);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe('crear un curso: solo en grupos de su nivel o carrera', () => {
  function armar(grupo: typeof GRUPO_ISC) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      grupoEscolar: { findFirst: jest.fn().mockResolvedValue(grupo) },
    };
    const lms = { crearCurso: jest.fn().mockResolvedValue({ id: 'nuevo' }) };
    const ctl = new AulaController(lms as never, prisma as never, {} as never, {} as never, {} as never);
    return { lms, ctl };
  }

  it('un grupo de otra carrera da 403 y no se crea nada', async () => {
    const { lms, ctl } = armar(GRUPO_LIC);
    expect(await error(ctl.crearCurso('t1', DIRECTOR, { grupoId: 'g-lic', nombre: 'Cálculo' }))).toBeInstanceOf(
      ForbiddenException,
    );
    expect(lms.crearCurso).not.toHaveBeenCalled();
  });

  it('un grupo de su carrera sí', async () => {
    const { lms, ctl } = armar(GRUPO_ISC);
    await ctl.crearCurso('t1', DIRECTOR, { grupoId: 'g-isc', nombre: 'Cálculo' });
    expect(lms.crearCurso).toHaveBeenCalledTimes(1);
  });
});

describe('horario: solo los bloques de sus cursos', () => {
  const bloque = { cursoId: 'c1', dia: 1, inicio: '08:00', fin: '08:50', aula: 'A1' };

  it('crear un bloque en un curso de otra carrera da 403 y no abre la transacción', async () => {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      curso: {
        findFirst: jest.fn().mockImplementation((args: { select?: { grupoId?: boolean } }) =>
          Promise.resolve(args?.select?.grupoId ? { grupoId: 'g1', docentes: [] } : { grupo: GRUPO_LIC }),
        ),
      },
      $transaction: jest.fn(),
    };
    const svc = new HorarioService(prisma as never, {} as never, {} as never);
    expect(await error(svc.crear('t1', bloque, new Date(), DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('borrar el bloque de un curso de otra carrera da 403 y no borra', async () => {
    const deleteMany = jest.fn();
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      bloqueHorario: { findFirst: jest.fn().mockResolvedValue({ cursoId: 'c1' }), deleteMany },
      curso: { findFirst: cursoEn(GRUPO_LIC) },
    };
    const svc = new HorarioService(prisma as never, {} as never, {} as never);
    expect(await error(svc.borrar('t1', 'b1', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('borrar el bloque de un curso de su carrera sí borra', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      bloqueHorario: { findFirst: jest.fn().mockResolvedValue({ cursoId: 'c1' }), deleteMany },
      curso: { findFirst: cursoEn(GRUPO_ISC) },
    };
    const svc = new HorarioService(prisma as never, {} as never, {} as never);
    await expect(svc.borrar('t1', 'b1', DIRECTOR)).resolves.toEqual({ borrado: true });
  });
});

describe('carreras: la dirección de una carrera no crea, no edita las de otra y no mueve grupos entre carreras', () => {
  function armar(filas: unknown[]) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      programaAcademico: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prog-lic', nombre: 'Lic', clave: 'LIC', activo: true }),
        create: jest.fn().mockResolvedValue({ id: 'nuevo' }),
        update: jest.fn().mockResolvedValue({ id: 'prog-lic' }),
      },
      grupoEscolar: {
        findFirst: jest.fn().mockResolvedValue({ id: 'g1', nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }),
        update: jest.fn().mockResolvedValue({ id: 'g1' }),
      },
    };
    return { prisma, svc: new ProgramasService(prisma as never) };
  }

  it('dar de alta una carrera es del plantel entero: una dirección con carrera, 403', async () => {
    const { prisma, svc } = armar(CARRERA_ISC);
    expect(await error(svc.crear('t1', { nombre: 'Nueva', clave: 'NUE' }, DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.programaAcademico.create).not.toHaveBeenCalled();
  });

  it('administración y rectoría sí dan de alta', async () => {
    for (const quien of [ADMIN, RECTOR]) {
      const { prisma, svc } = armar(CARRERA_ISC);
      prisma.programaAcademico.findFirst.mockResolvedValue(null);
      await svc.crear('t1', { nombre: 'Nueva', clave: 'NUE' }, quien);
      expect(prisma.programaAcademico.create).toHaveBeenCalledTimes(1);
    }
  });

  it('editar una carrera ajena da 403', async () => {
    const { prisma, svc } = armar(CARRERA_ISC);
    expect(await error(svc.editar('t1', 'prog-lic', { nombre: 'Otro' }, DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.programaAcademico.update).not.toHaveBeenCalled();
  });

  it('pasar un grupo suyo a otra carrera (o traerse uno ajeno) da 403', async () => {
    const { prisma, svc } = armar(CARRERA_ISC);
    // El grupo es de ISC (suyo) pero el destino es otra carrera.
    expect(await error(svc.asignarGrupo('t1', 'g1', 'prog-lic', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    // El grupo es de otra carrera (se lo quiere traer).
    prisma.grupoEscolar.findFirst.mockResolvedValue({ id: 'g2', nivel: 'UNIVERSIDAD', programaId: 'prog-lic' });
    expect(await error(svc.asignarGrupo('t1', 'g2', 'prog-isc', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.grupoEscolar.update).not.toHaveBeenCalled();
  });

  it('una dirección sin nivel ni carrera no toca nada y el 403 dice a quién pedirla', async () => {
    const { svc } = armar([]);
    const e = await error(svc.asignarGrupo('t1', 'g1', 'prog-isc', DIRECTOR));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toContain(MENSAJE_DIRECCION_SIN_ALCANCE);
  });
});

describe('alertas de acceso: solo las de sus alumnos', () => {
  function armar(filas: unknown[]) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      alertaAcceso: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    return { prisma, svc: new AlertasAccesoService(prisma as never) };
  }
  const recorte = (where: unknown) => JSON.stringify(where);

  it('listar y resumen llevan el recorte al where; administración no', async () => {
    const { prisma, svc } = armar(NIVEL_PRIMARIA);
    await svc.listar('t1', {} as never, DIRECTOR);
    await svc.resumen('t1', DIRECTOR);
    expect(recorte(prisma.alertaAcceso.findMany.mock.calls[0][0].where)).toContain('"PRIMARIA"');
    expect(recorte(prisma.alertaAcceso.groupBy.mock.calls[0][0].where)).toContain('"PRIMARIA"');
    expect(recorte(prisma.alertaAcceso.count.mock.calls[0][0].where)).toContain('"PRIMARIA"');

    const todo = armar(NIVEL_PRIMARIA);
    await todo.svc.listar('t1', {} as never, ADMIN);
    expect(recorte(todo.prisma.alertaAcceso.findMany.mock.calls[0][0].where)).not.toContain('"alumno"');
  });

  it('atender una alerta ajena es «no existe» y atender todas se recorta', async () => {
    const { prisma, svc } = armar(NIVEL_PRIMARIA);
    expect(await error(svc.atender('t1', 'al1', { estado: 'ATENDIDA' } as never, DIRECTOR))).toBeInstanceOf(
      NotFoundException,
    );
    expect(recorte(prisma.alertaAcceso.findFirst.mock.calls[0][0].where)).toContain('"PRIMARIA"');
    await svc.atenderTodas('t1', { estado: 'ATENDIDA' } as never, DIRECTOR);
    expect(recorte(prisma.alertaAcceso.updateMany.mock.calls[0][0].where)).toContain('"PRIMARIA"');
  });

  it('una dirección sin nivel ni carrera: 403 que dice a quién pedirlo, no una bandeja vacía', async () => {
    const { prisma, svc } = armar([]);
    for (const llamada of [
      () => svc.listar('t1', {} as never, DIRECTOR),
      () => svc.resumen('t1', DIRECTOR),
      () => svc.atenderTodas('t1', { estado: 'ATENDIDA' } as never, DIRECTOR),
    ]) {
      const e = await error(llamada());
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as Error).message).toContain(MENSAJE_DIRECCION_SIN_ALCANCE);
    }
    expect(prisma.alertaAcceso.updateMany).not.toHaveBeenCalled();
  });
});

describe('crear la cuenta de un tutor: tienen que estar TODOS los hijos dentro', () => {
  it('una familia con un hijo de primaria y otro de secundaria no la toma la dirección de primaria', async () => {
    const crearTutor = jest.fn();
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      // hijos de la familia, luego los que caen en el alcance
      alumno: { count: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(1) },
    };
    const familias = new FamiliasService(prisma as never, {} as never);
    familias.crearTutor = crearTutor;
    const ctl = new FamiliasController(familias);
    expect(await error(ctl.crearTutor('t1', 'f1', {} as never, DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(crearTutor).not.toHaveBeenCalled();
  });
});
