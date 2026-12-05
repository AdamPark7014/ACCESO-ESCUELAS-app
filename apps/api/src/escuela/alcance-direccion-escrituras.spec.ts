import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import { AlertasAccesoService } from './orquestacion/alertas-acceso.service';
import { ReglasAccesoService } from './orquestacion/reglas-acceso.service';
import { PreferenciasAvisoService } from './avisos/preferencias.service';
import { AlumnosService } from './alumnos.service';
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

describe('corregir un alumno: el DESTINO también tiene que ser suyo (revisión fría ronda 3)', () => {
  function armar(filas: unknown[], alumno = { nivel: 'PRIMARIA', grupoId: 'g1' }, grupo: unknown = { programaId: null }) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      alumno: {
        findFirst: jest.fn().mockResolvedValue(alumno),
        // hijos de la familia de destino y cuántos caen dentro del alcance
        count: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(0),
      },
      grupoEscolar: { findFirst: jest.fn().mockResolvedValue(grupo) },
    };
    return { prisma, svc: new AlumnosService(prisma as never) };
  }

  it('sacar a su alumno de su nivel (PATCH nivel) da 403', async () => {
    const { svc } = armar(NIVEL_PRIMARIA);
    expect(await error(svc.exigirCambioEnAlcance('t1', DIRECTOR, 'a1', { nivel: 'SECUNDARIA' }))).toBeInstanceOf(
      ForbiddenException,
    );
    await expect(svc.exigirCambioEnAlcance('t1', DIRECTOR, 'a1', { nivel: 'PRIMARIA' })).resolves.toBeUndefined();
  });

  it('pasarlo a un grupo de otra carrera da 403', async () => {
    const { svc } = armar(CARRERA_ISC, { nivel: 'UNIVERSIDAD', grupoId: 'g-isc' }, { programaId: 'prog-lic' });
    expect(await error(svc.exigirCambioEnAlcance('t1', DIRECTOR, 'a1', { grupoId: 'g-lic' }))).toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('meterlo en una familia con hijos de otro nivel (2 hijos, 0 dentro) da 403; en una sin hijos, no', async () => {
    const { svc } = armar(NIVEL_PRIMARIA);
    expect(await error(svc.exigirCambioEnAlcance('t1', DIRECTOR, 'a1', { familiaId: 'f-sec' }))).toBeInstanceOf(
      ForbiddenException,
    );
    const vacia = armar(NIVEL_PRIMARIA);
    vacia.prisma.alumno.count = jest.fn().mockResolvedValue(0);
    await expect(vacia.svc.exigirCambioEnAlcance('t1', DIRECTOR, 'a1', { familiaId: 'f-nueva' })).resolves.toBeUndefined();
  });

  it('el alta con la familia de otro nivel también da 403', async () => {
    const { svc } = armar(NIVEL_PRIMARIA);
    expect(
      await error(svc.exigirNuevoEnAlcance('t1', DIRECTOR, { nivel: 'PRIMARIA', familiaId: 'f-sec' })),
    ).toBeInstanceOf(ForbiddenException);
  });

  it('administración y rectoría no se recortan y no tocan la base', async () => {
    for (const quien of [ADMIN, RECTOR]) {
      const { prisma, svc } = armar(NIVEL_PRIMARIA);
      await expect(
        svc.exigirCambioEnAlcance('t1', quien, 'a1', { nivel: 'SECUNDARIA', familiaId: 'f-sec', grupoId: 'g9' }),
      ).resolves.toBeUndefined();
      expect(prisma.alumno.findFirst).not.toHaveBeenCalled();
    }
  });
});

describe('avisos de una familia (?tutorId=): solo quien gestiona familias y, con nivel, familias enteras suyas', () => {
  function armar(filas: unknown[]) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      tutor: { findFirst: jest.fn().mockResolvedValue({ familiaId: 'f1' }) },
      alumno: { count: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(1) },
    };
    return { prisma, svc: new PreferenciasAvisoService(prisma as never) };
  }
  const CAJA = { ...DIRECTOR, id: 'u-caja', rolReal: 'CAJA' as const };
  const PREFECTO = { id: 'u-pre', email: 'p@x.mx', rol: 'DIRECTOR' as const, rolReal: 'PREFECTO' as const, tenantId: 't1' };
  const TUTOR = { id: 'u-tut', email: 't@x.mx', rol: 'TUTOR' as const, tenantId: 't1', tutorId: 'tu1' };

  it('caja y prefectura (como dirección) no apagan el «no llegó» de una familia', async () => {
    for (const quien of [CAJA, PREFECTO]) {
      const { svc } = armar(NIVEL_PRIMARIA);
      expect(await error(svc.exigirPuedeConfigurar('t1', quien, 'tu9'))).toBeInstanceOf(ForbiddenException);
    }
  });

  it('una dirección de primaria no configura a una familia con un hijo de otro nivel (todos dentro)', async () => {
    const { svc } = armar(NIVEL_PRIMARIA);
    expect(await error(svc.exigirPuedeConfigurar('t1', DIRECTOR, 'tu9'))).toBeInstanceOf(ForbiddenException);
  });

  it('administración, rectoría y la propia familia sí', async () => {
    for (const quien of [ADMIN, RECTOR]) {
      const { svc } = armar(NIVEL_PRIMARIA);
      await expect(svc.exigirPuedeConfigurar('t1', quien, 'tu9')).resolves.toBeUndefined();
    }
    const { svc, prisma } = armar(NIVEL_PRIMARIA);
    await expect(svc.exigirPuedeConfigurar('t1', TUTOR, 'tu1')).resolves.toBeUndefined();
    expect(prisma.tutor.findFirst).not.toHaveBeenCalled();
  });
});

describe('reglas de acceso: son del plantel entero', () => {
  function armar(filas: unknown[]) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      reglaAcceso: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
      persona: {
        findFirst: jest.fn().mockResolvedValue({
          nombre: 'Luis',
          tipo: 'ALUMNO',
          alumno: { nivel: 'UNIVERSIDAD', grupoId: 'g-lic', grupo: { programaId: 'prog-lic' } },
        }),
      },
    };
    const orquestacion = { invalidar: jest.fn() };
    return { prisma, svc: new ReglasAccesoService(prisma as never, orquestacion as never, {} as never) };
  }

  it('una dirección con nivel o carrera no crea, edita ni borra una regla', async () => {
    const { prisma, svc } = armar(CARRERA_ISC);
    expect(await error(svc.crear('t1', { nombre: 'x' } as never, DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(await error(svc.actualizar('t1', 'r1', { nombre: 'x' } as never, DIRECTOR))).toBeInstanceOf(
      ForbiddenException,
    );
    expect(await error(svc.eliminar('t1', 'r1', DIRECTOR))).toBeInstanceOf(ForbiddenException);
    expect(prisma.reglaAcceso.create).not.toHaveBeenCalled();
    expect(prisma.reglaAcceso.update).not.toHaveBeenCalled();
    expect(prisma.reglaAcceso.delete).not.toHaveBeenCalled();
  });

  it('sin nivel ni carrera el 403 dice a quién pedirlo', async () => {
    const { svc } = armar([]);
    const e = await error(svc.eliminar('t1', 'r1', DIRECTOR));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toContain(MENSAJE_DIRECCION_SIN_ALCANCE);
  });

  it('simular con un alumno de otra carrera da 403 y no devuelve su nombre', async () => {
    const { svc } = armar(CARRERA_ISC);
    expect(
      await error(svc.simular('t1', { tipoPersona: 'ALUMNO', personaId: 'p-lic', fecha: '2026-09-02', hora: '08:00', sentido: 'ENTRADA' } as never, DIRECTOR)),
    ).toBeInstanceOf(ForbiddenException);
  });
});
