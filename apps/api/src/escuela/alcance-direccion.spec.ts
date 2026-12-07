import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  MENSAJE_CUENTA_DE_TODO_EL_PLANTEL,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL,
} from '@escuela/dominio';
import {
  alcanceDeLaDireccion,
  dondeAlumno,
  dondeGrupo,
  exigirAlumnoIdEnAlcance,
  exigirAlumnosIdsEnAlcance,
  exigirCuentaEnAlcance,
  exigirCursoIdEnAlcance,
  exigirFamiliaIdEnAlcance,
  exigirGrupoIdEnAlcance,
} from './alcance-direccion';
import { AlumnosService } from './alumnos.service';
import { CalificacionesService } from './calificaciones.service';
import { FamiliasService } from './familias.service';
import { FichaMedicaService } from './ficha-medica.service';
import { IncidenciasService } from './incidencias.service';
import { InasistenciaService } from './inasistencia.service';
import { JustificantesService } from './justificantes.service';
import { MateriasService } from './materias.service';
import { PeriodosService } from './periodos.service';
import { ResumenService } from './resumen.service';

/**
 * Decisión de Adam, 05-12-2026 (a): cada DIRECTOR ve solo su nivel o su
 * carrera; rectoría y administración ven todo. Datos de menores: lo que no se
 * asignó no se ve (falla cerrado).
 *
 * La regla pura está en `packages/dominio/src/alcance-direccion.spec.ts`; aquí
 * se prueba que cada puerta de la API la aplica.
 */

const DIRECTOR = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR' as const, tenantId: 't1' };
const RECTOR = { ...DIRECTOR, id: 'u-rec', rolReal: 'RECTOR' as const };
const ADMIN = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN' as const, tenantId: 't1' };

const NIVEL_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];
const CARRERA_ISC = [{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }];

function prismaCon(filas: unknown[], extra: Record<string, unknown> = {}) {
  return {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
    ...extra,
  } as never;
}

describe('alcanceDeLaDireccion', () => {
  it('administración y rectoría: TODO, sin tocar la base', async () => {
    const prisma = prismaCon(NIVEL_PRIMARIA);
    for (const quien of [ADMIN, RECTOR]) {
      expect(await alcanceDeLaDireccion(prisma, 't1', quien)).toEqual({ tipo: 'TODO' });
    }
    expect((prisma as never as { asignacionDeAlcance: { findMany: jest.Mock } }).asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });

  it('dirección: lee solo sus asignaciones vigentes de nivel o carrera', async () => {
    const prisma = prismaCon(NIVEL_PRIMARIA);
    expect(await alcanceDeLaDireccion(prisma, 't1', DIRECTOR)).toEqual({
      tipo: 'RECORTADO',
      niveles: ['PRIMARIA'],
      programaIds: [],
    });
    const donde = (prisma as never as { asignacionDeAlcance: { findMany: jest.Mock } }).asignacionDeAlcance.findMany.mock.calls[0][0].where;
    expect(donde).toMatchObject({ tenantId: 't1', usuarioId: 'u-dir' });
    expect(donde.OR).toEqual([{ hasta: null }, { hasta: { gt: expect.any(Date) } }]);
  });

  it('sin asignación: SIN_ASIGNAR, no «todo el plantel»', async () => {
    expect(await alcanceDeLaDireccion(prismaCon([]), 't1', DIRECTOR)).toEqual({ tipo: 'SIN_ASIGNAR' });
  });
});

describe('dondeAlumno y dondeGrupo', () => {
  it('TODO no recorta; SIN_ASIGNAR no deja pasar a nadie', () => {
    expect(dondeAlumno({ tipo: 'TODO' })).toEqual({});
    expect(dondeAlumno({ tipo: 'SIN_ASIGNAR' })).toEqual({ id: { in: [] } });
    expect(dondeGrupo({ tipo: 'TODO' })).toEqual({});
    expect(dondeGrupo({ tipo: 'SIN_ASIGNAR' })).toEqual({ id: { in: [] } });
  });

  it('un nivel recorta por Alumno.nivel y una carrera por la de su grupo o la de su plan de estudios', () => {
    expect(dondeAlumno({ tipo: 'RECORTADO', niveles: ['PRIMARIA'], programaIds: [] })).toEqual({
      OR: [{ nivel: { in: ['PRIMARIA'] } }],
    });
    expect(dondeAlumno({ tipo: 'RECORTADO', niveles: [], programaIds: ['p1'] })).toEqual({
      OR: [{ grupo: { is: { programaId: { in: ['p1'] } } } }, { planEstudios: { is: { programaId: { in: ['p1'] } } } }],
    });
    expect(dondeGrupo({ tipo: 'RECORTADO', niveles: ['PRIMARIA'], programaIds: ['p1'] })).toEqual({
      OR: [{ nivel: { in: ['PRIMARIA'] } }, { programaId: { in: ['p1'] } }],
    });
  });
});

describe('exigir… por id', () => {
  it('un alumno universitario queda fuera de la dirección de primaria (403), uno de primaria no', async () => {
    const prisma = prismaCon(NIVEL_PRIMARIA, {
      alumno: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ nivel: 'UNIVERSIDAD', grupo: { programaId: 'prog-isc' } })
          .mockResolvedValueOnce({ nivel: 'PRIMARIA', grupo: { programaId: null } }),
      },
    });
    await expect(exigirAlumnoIdEnAlcance(prisma as never, 't1', DIRECTOR, 'al-u')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(exigirAlumnoIdEnAlcance(prisma as never, 't1', DIRECTOR, 'al-p')).resolves.toBeUndefined();
  });

  it('un grupo y un curso de otra carrera quedan fuera', async () => {
    const prisma = prismaCon(CARRERA_ISC, {
      grupoEscolar: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ nivel: 'UNIVERSIDAD', programaId: 'prog-lic' })
          .mockResolvedValueOnce({ nivel: 'UNIVERSIDAD', programaId: 'prog-isc' }),
      },
      curso: {
        findFirst: jest.fn().mockResolvedValue({ grupo: { nivel: 'UNIVERSIDAD', programaId: 'prog-lic' } }),
      },
    });
    await expect(exigirGrupoIdEnAlcance(prisma as never, 't1', DIRECTOR, 'g-lic')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(exigirGrupoIdEnAlcance(prisma as never, 't1', DIRECTOR, 'g-isc')).resolves.toBeUndefined();
    await expect(exigirCursoIdEnAlcance(prisma as never, 't1', DIRECTOR, 'c-lic')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('una familia: «al menos un hijo dentro» o, para credenciales, «todos los hijos dentro»', async () => {
    // count se llama dos veces, en este orden: hijos de la familia y los que caen en el alcance.
    const conHijos = (hijos: number, dentro: number) =>
      prismaCon(NIVEL_PRIMARIA, {
        alumno: { count: jest.fn().mockResolvedValueOnce(hijos).mockResolvedValueOnce(dentro) },
      });
    // Familia solo de secundaria: fuera.
    await expect(exigirFamiliaIdEnAlcance(conHijos(2, 0), 't1', DIRECTOR, 'f1')).rejects.toThrow(
      ForbiddenException,
    );
    // Familia con un hijo de primaria y otro de secundaria: basta uno para la ficha...
    await expect(exigirFamiliaIdEnAlcance(conHijos(2, 1), 't1', DIRECTOR, 'f1')).resolves.toBeUndefined();
    // ...pero para tomar la cuenta del adulto (que ve a TODOS los hijos) tienen que estar todos dentro.
    await expect(
      exigirFamiliaIdEnAlcance(conHijos(2, 1), 't1', DIRECTOR, 'f1', 'todos'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      exigirFamiliaIdEnAlcance(conHijos(2, 2), 't1', DIRECTOR, 'f1', 'todos'),
    ).resolves.toBeUndefined();
    // Una familia recién creada, sin hijos, no tiene a quién proteger.
    await expect(exigirFamiliaIdEnAlcance(conHijos(0, 0), 't1', DIRECTOR, 'f1')).resolves.toBeUndefined();
    // Administración y rectoría: sin tocar la base.
    const sinBase = prismaCon(NIVEL_PRIMARIA, { alumno: { count: jest.fn() } });
    await expect(exigirFamiliaIdEnAlcance(sinBase, 't1', ADMIN, 'f1', 'todos')).resolves.toBeUndefined();
    await expect(exigirFamiliaIdEnAlcance(sinBase, 't1', RECTOR, 'f1', 'todos')).resolves.toBeUndefined();
  });

  it('una dirección sin nivel ni carrera no toca ninguna familia, ni la vacía', async () => {
    const prisma = prismaCon([], { alumno: { count: jest.fn().mockResolvedValue(0) } });
    await expect(exigirFamiliaIdEnAlcance(prisma, 't1', DIRECTOR, 'f1')).rejects.toThrow(
      MENSAJE_DIRECCION_SIN_ALCANCE,
    );
  });

  it('pase de lista en lote: todo o nada', async () => {
    const prisma = prismaCon(NIVEL_PRIMARIA, { alumno: { count: jest.fn().mockResolvedValue(1) } });
    await expect(
      exigirAlumnosIdsEnAlcance(prisma as never, 't1', DIRECTOR, ['a1', 'a2']),
    ).rejects.toThrow(ForbiddenException);
    const ok = prismaCon(NIVEL_PRIMARIA, { alumno: { count: jest.fn().mockResolvedValue(2) } });
    await expect(
      exigirAlumnosIdsEnAlcance(ok as never, 't1', DIRECTOR, ['a1', 'a2']),
    ).resolves.toBeUndefined();
  });
});

describe('puertas de la API para una dirección con nivel o carrera', () => {
  it('padrón: el recorte llega a la consulta con AND y sin sobrescribir los filtros del usuario', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      alumno: { findMany },
    };
    const svc = new AlumnosService(prisma as never);
    const recorte = await svc.recorteDeDireccion('t1', DIRECTOR);
    await svc.listar('t1', { nivel: 'UNIVERSIDAD' } as never, recorte);
    const where = findMany.mock.calls[0][0].where;
    // Pidió universitarios: sale la intersección (vacía), no los universitarios.
    expect(where.nivel).toBe('UNIVERSIDAD');
    expect(where.AND).toEqual([{ OR: [{ nivel: { in: ['PRIMARIA'] } }] }]);
  });

  it('alta de alumno: una dirección solo da de alta en su nivel o carrera', async () => {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      grupoEscolar: { findFirst: jest.fn().mockResolvedValue({ programaId: null }) },
    };
    const svc = new AlumnosService(prisma as never);
    await expect(svc.exigirNuevoEnAlcance('t1', DIRECTOR, { nivel: 'UNIVERSIDAD' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.exigirNuevoEnAlcance('t1', DIRECTOR, { nivel: 'PRIMARIA', grupoId: 'g1' })).resolves.toBeUndefined();
    // Administración y rectoría: sin tocar la base.
    const libre = new AlumnosService({} as never);
    await expect(libre.exigirNuevoEnAlcance('t1', ADMIN, { nivel: 'UNIVERSIDAD' })).resolves.toBeUndefined();
    await expect(libre.exigirNuevoEnAlcance('t1', RECTOR, { nivel: 'UNIVERSIDAD' })).resolves.toBeUndefined();
  });

  it('padrón: rectoría y administración no se recortan', async () => {
    const svc = new AlumnosService({} as never);
    expect(await svc.recorteDeDireccion('t1', RECTOR)).toBeUndefined();
    expect(await svc.recorteDeDireccion('t1', ADMIN)).toBeUndefined();
  });

  it('padrón: sin asignación, 403 que dice a quién pedirla (no una lista vacía)', async () => {
    const prisma = { asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) } };
    const svc = new AlumnosService(prisma as never);
    await expect(svc.recorteDeDireccion('t1', DIRECTOR)).rejects.toThrow(/pide a administración/i);
  });

  it('familias: solo con un hijo dentro, y los hijos de otro nivel ni viajan', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      familia: { findMany },
    };
    const svc = new FamiliasService(prisma as never, {} as never);
    const donde = await svc.dondeDeDireccion('t1', DIRECTOR);
    await svc.listar('t1', {}, donde);
    const args = findMany.mock.calls[0][0];
    expect(args.where.AND).toEqual([{ alumnos: { some: donde } }]);
    expect(args.include.alumnos.where).toEqual(donde);
  });

  it('ficha médica: la dirección de primaria no lee la de un universitario', async () => {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      alumno: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'al-u',
          grupoId: 'g-u',
          nivel: 'UNIVERSIDAD',
          grupo: { programaId: 'prog-isc' },
        }),
      },
      fichaMedica: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new FichaMedicaService(prisma as never, {} as never, {} as never, {
      avisoVigente: jest.fn().mockResolvedValue(null),
      vistasDeAlumno: jest.fn().mockResolvedValue([]),
    } as never);
    await expect(svc.leer('t1', 'al-u', DIRECTOR)).rejects.toThrow(/otro nivel o carrera/i);
    expect(prisma.fichaMedica.findUnique).not.toHaveBeenCalled();
  });

  it('ficha médica: sin asignación el mensaje dice a quién pedirla', async () => {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'al', grupoId: null, nivel: 'PRIMARIA', grupo: null }),
      },
    };
    const svc = new FichaMedicaService(prisma as never, {} as never, {} as never, {} as never);
    await expect(svc.leer('t1', 'al', DIRECTOR)).rejects.toThrow(/pide a administración/i);
  });

  it('incidencias: la lista se recorta al alcance y un reporte ajeno no existe (404)', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const findFirst = jest.fn().mockResolvedValue({
      id: 'i1',
      alumno: { id: 'al-u', nivel: 'UNIVERSIDAD', grupo: { programaId: 'prog-isc' } },
    });
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      incidencia: { findMany, findFirst },
    };
    const svc = new IncidenciasService(prisma as never, {} as never, {} as never, {} as never);
    await svc.listar('t1', DIRECTOR, {});
    expect(findMany.mock.calls[0][0].where.alumno).toEqual({ OR: [{ nivel: { in: ['PRIMARIA'] } }] });
    await expect(svc.detalle('t1', 'i1', DIRECTOR)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('justificantes: la lista y el buscador se recortan al alcance', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(CARRERA_ISC) },
      justificante: { findMany },
    };
    const svc = new JustificantesService(prisma as never);
    await svc.listar('t1', DIRECTOR, {});
    expect(findMany.mock.calls[0][0].where.alumno).toEqual({
      OR: [{ grupo: { is: { programaId: { in: ['prog-isc'] } } } }, { planEstudios: { is: { programaId: { in: ['prog-isc'] } } } }],
    });
  });

  it('calificaciones: las de un alumno fuera de alcance dan 403', async () => {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      alumno: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'al-u',
          grupoId: 'g-u',
          nivel: 'UNIVERSIDAD',
          grupo: { programaId: 'prog-isc' },
        }),
      },
      calificacion: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const svc = new CalificacionesService(prisma as never, {} as never, {} as never);
    await expect(svc.listarPorAlumno('t1', 'al-u', DIRECTOR)).rejects.toThrow(/otro nivel o carrera/i);
    expect(prisma.calificacion.findMany).not.toHaveBeenCalled();
  });

  it('inasistencia: el informe de una dirección se calcula solo sobre sus alumnos', async () => {
    const prisma = { asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) } };
    const svc = new InasistenciaService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    expect(await svc.dondeDeDireccion('t1', DIRECTOR)).toEqual({ OR: [{ nivel: { in: ['PRIMARIA'] } }] });
    expect(await svc.dondeDeDireccion('t1', ADMIN)).toBeUndefined();
    expect(await svc.dondeDeDireccion('t1', RECTOR)).toBeUndefined();
  });

  it('inasistencia: una dirección con nivel NO encola los avisos de todo el plantel (403)', async () => {
    const prisma = { asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) } };
    const svc = new InasistenciaService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    await expect(svc.ejecutar('t1', {}, DIRECTOR)).rejects.toThrow(/todo el plantel/i);
  });

  it('boletas: la lista de dirección con nivel solo trae las de sus alumnos', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      boleta: { findMany },
    };
    const svc = new CalificacionesService(prisma as never, {} as never, {} as never);
    await svc.listarBoletas('t1', DIRECTOR);
    expect(findMany.mock.calls[0][0].where.alumno).toEqual({ OR: [{ nivel: { in: ['PRIMARIA'] } }] });
  });

  it('panel: los números de una dirección con nivel cuentan solo a los suyos', async () => {
    const alumnoFindMany = jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);
    const count = (n: number) => jest.fn().mockResolvedValue(n);
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(NIVEL_PRIMARIA) },
      alumno: { findMany: alumnoFindMany, count: count(2) },
      tutor: { count: count(3) },
      cargoPlataforma: { count: count(0) },
      asistenciaMarcaje: { count: count(2) },
    };
    const svc = new ResumenService(prisma as never, {} as never);
    const r = await svc.obtener('t1', DIRECTOR);
    expect(r.alumnos).toBe(2);
    expect(alumnoFindMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
      activo: true,
      OR: [{ nivel: { in: ['PRIMARIA'] } }],
    });
    expect(prisma.tutor.count.mock.calls[0][0].where.familia).toEqual({
      alumnos: { some: { OR: [{ nivel: { in: ['PRIMARIA'] } }] } },
    });
    expect(prisma.asistenciaMarcaje.count.mock.calls[0][0].where.alumnoId).toEqual({ in: ['a1', 'a2'] });
  });
});

/**
 * Tercera pasada de (a): tres rutas que una dirección con nivel o carrera aún usaba sobre todo el plantel.
 * Periodos del ciclo (se consultan, no se cambian: un periodo no tiene nivel), reenviar invitaciones (solo a
 * las cuentas de su recorte) y promedio de una materia (solo con los cursos de sus grupos).
 */
describe('cuentas de su recorte: reenviar una invitación', () => {
  const DOCENTE = { id: 'u-doc', rol: 'DOCENTE' };
  const base = (extra: Record<string, unknown> = {}) =>
    prismaCon(NIVEL_PRIMARIA, {
      tutor: { findFirst: jest.fn().mockResolvedValue({ familiaId: 'f1' }) },
      alumno: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue({ nivel: 'PRIMARIA', grupo: null }),
      },
      docenteCurso: { count: jest.fn().mockResolvedValue(0) },
      curso: { count: jest.fn().mockResolvedValue(0) },
      ...extra,
    }) as never as Parameters<typeof exigirCuentaEnAlcance>[0];

  it('administración y rectoría invitan a cualquiera, sin tocar la base', async () => {
    const prisma = base();
    for (const quien of [ADMIN, RECTOR]) {
      await expect(
        exigirCuentaEnAlcance(prisma, 't1', quien, { id: 'x', rol: 'CAJA' }),
      ).resolves.toBeUndefined();
    }
    expect((prisma as never as { asignacionDeAlcance: { findMany: jest.Mock } }).asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });

  it('una dirección sin nivel ni carrera no invita a nadie', async () => {
    const prisma = prismaCon([], {}) as never as Parameters<typeof exigirCuentaEnAlcance>[0];
    await expect(exigirCuentaEnAlcance(prisma, 't1', DIRECTOR, DOCENTE)).rejects.toThrow(
      MENSAJE_DIRECCION_SIN_ALCANCE,
    );
  });

  it('una familia: solo si TODOS sus hijos están en su recorte (el adulto los ve a todos)', async () => {
    // count se llama dos veces: hijos de la familia y los que caen en el alcance.
    const conHijos = (hijos: number, dentro: number) =>
      base({ alumno: { count: jest.fn().mockResolvedValueOnce(hijos).mockResolvedValueOnce(dentro) } });
    const tutor = { id: 'u-tut', rol: 'TUTOR', tutorId: 'tu1' };
    await expect(exigirCuentaEnAlcance(conHijos(2, 2), 't1', DIRECTOR, tutor)).resolves.toBeUndefined();
    await expect(exigirCuentaEnAlcance(conHijos(2, 1), 't1', DIRECTOR, tutor)).rejects.toThrow(
      MENSAJE_FUERA_DE_ALCANCE,
    );
    // Una cuenta de familia que ni apunta a su tutor no se puede demostrar de su recorte.
    await expect(
      exigirCuentaEnAlcance(conHijos(1, 1), 't1', DIRECTOR, { id: 'u-tut', rol: 'TUTOR', tutorId: null }),
    ).rejects.toThrow(MENSAJE_CUENTA_DE_TODO_EL_PLANTEL);
  });

  it('un alumno: solo si su ficha cae en el recorte', async () => {
    const alumno = { id: 'u-alu', rol: 'ALUMNO', alumnoId: 'a1' };
    await expect(exigirCuentaEnAlcance(base(), 't1', DIRECTOR, alumno)).resolves.toBeUndefined();
    const deSecundaria = base({
      alumno: { count: jest.fn(), findFirst: jest.fn().mockResolvedValue({ nivel: 'SECUNDARIA', grupo: null }) },
    });
    await expect(exigirCuentaEnAlcance(deSecundaria, 't1', DIRECTOR, alumno)).rejects.toThrow(
      MENSAJE_FUERA_DE_ALCANCE,
    );
    await expect(
      exigirCuentaEnAlcance(base(), 't1', DIRECTOR, { id: 'u-alu', rol: 'ALUMNO', alumnoId: null }),
    ).rejects.toThrow(MENSAJE_CUENTA_DE_TODO_EL_PLANTEL);
  });

  it('un maestro: solo si da clase en algún grupo de su recorte, vigente', async () => {
    const ahora = new Date('2026-12-05T12:00:00Z');
    const conClases = base({ docenteCurso: { count: jest.fn().mockResolvedValue(1) } });
    await expect(exigirCuentaEnAlcance(conClases, 't1', DIRECTOR, DOCENTE, ahora)).resolves.toBeUndefined();
    const dc = (conClases as never as { docenteCurso: { count: jest.Mock } }).docenteCurso.count;
    expect(dc.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      usuarioId: 'u-doc',
      OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      curso: { grupo: { OR: [{ nivel: { in: ['PRIMARIA'] } }] } },
    });
    // El titular que aún está en el campo viejo del curso también cuenta.
    const titular = base({ curso: { count: jest.fn().mockResolvedValue(1) } });
    await expect(exigirCuentaEnAlcance(titular, 't1', DIRECTOR, DOCENTE)).resolves.toBeUndefined();
    // Un maestro sin una sola clase en su recorte (o sin clases) es de otro nivel o aún de nadie.
    await expect(exigirCuentaEnAlcance(base(), 't1', DIRECTOR, DOCENTE)).rejects.toThrow(
      MENSAJE_CUENTA_DE_TODO_EL_PLANTEL,
    );
  });

  it('el resto del personal es de todo el plantel: no lo invita una dirección con nivel o carrera', async () => {
    for (const rol of ['RECTOR', 'CAJA', 'DIRECTOR', 'PREFECTO', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'OPERADOR']) {
      await expect(exigirCuentaEnAlcance(base(), 't1', DIRECTOR, { id: 'x', rol })).rejects.toThrow(
        MENSAJE_CUENTA_DE_TODO_EL_PLANTEL,
      );
    }
  });
});

describe('periodos del ciclo: una dirección con nivel o carrera los consulta, no los cambia', () => {
  const periodo = (id: string, orden: number) => ({
    id,
    nombre: `P${orden}`,
    orden,
    inicia: new Date('2026-08-01'),
    termina: new Date('2026-09-30'),
    peso: 0.5,
    cerradoEn: null,
    _count: { boletas: 3 },
  });
  function armar(filas: unknown[] = NIVEL_PRIMARIA) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      cicloEscolar: { findFirst: jest.fn().mockResolvedValue({ id: 'c1', tenantId: 't1', inicia: new Date(), termina: new Date() }) },
      periodoEvaluacion: {
        findMany: jest.fn().mockResolvedValue([periodo('p1', 1), periodo('p2', 2)]),
        findFirst: jest.fn().mockResolvedValue({ id: 'p1', tenantId: 't1', cicloId: 'c1', nombre: 'P1', orden: 1, cerradoEn: new Date() }),
        create: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
      boleta: { groupBy: jest.fn(), count: jest.fn(), updateMany: jest.fn() },
      calificacion: { groupBy: jest.fn(), count: jest.fn() },
    };
    return { prisma, svc: new PeriodosService(prisma as never) };
  }
  const datos = { nombre: 'P3', orden: 3, inicia: '2026-10-01', termina: '2026-11-30', peso: 0.3 };

  it('cada escritura le da 403 con el texto que dice quién las hace, y no escribe', async () => {
    const { prisma, svc } = armar();
    const llamadas: Array<[string, () => Promise<unknown>]> = [
      ['crear', () => svc.crear('t1', 'c1', DIRECTOR, datos)],
      ['actualizar', () => svc.actualizar('t1', 'p1', DIRECTOR, { peso: 0.2 })],
      ['cerrar', () => svc.cerrar('t1', 'p1', DIRECTOR, 'fin de trimestre')],
      ['reabrir', () => svc.reabrir('t1', 'p1', DIRECTOR, 'se capturó mal una nota')],
      ['normalizar', () => svc.normalizarPesos('t1', 'c1', DIRECTOR)],
      ['migrar', () => svc.migrar('t1', 'c1', DIRECTOR, {})],
      ['deshacer', () => svc.deshacerMigracion('t1', 'c1', DIRECTOR)],
      ['vista previa', () => svc.vistaPreviaMigracion('t1', 'c1', DIRECTOR)],
    ];
    for (const [nombre, llamar] of llamadas) {
      await expect(llamar()).rejects.toThrow(MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL);
      expect(nombre).toBeTruthy();
    }
    expect(prisma.periodoEvaluacion.create).not.toHaveBeenCalled();
    expect(prisma.periodoEvaluacion.update).not.toHaveBeenCalled();
    expect(prisma.periodoEvaluacion.deleteMany).not.toHaveBeenCalled();
    expect(prisma.boleta.updateMany).not.toHaveBeenCalled();
    expect(prisma.boleta.groupBy).not.toHaveBeenCalled();
  });

  it('sin nivel ni carrera el 403 dice a quién pedirlos', async () => {
    const { svc } = armar([]);
    await expect(svc.crear('t1', 'c1', DIRECTOR, datos)).rejects.toThrow(MENSAJE_DIRECCION_SIN_ALCANCE);
    await expect(svc.reabrir('t1', 'p1', DIRECTOR, 'motivo suficiente')).rejects.toThrow(
      MENSAJE_DIRECCION_SIN_ALCANCE,
    );
  });

  it('administración y rectoría los cambian como antes (sin leer el alcance en administración)', async () => {
    const { prisma, svc } = armar();
    prisma.periodoEvaluacion.findFirst.mockResolvedValue(null);
    prisma.periodoEvaluacion.create.mockResolvedValue({ ...periodo('p3', 3), id: 'p3' });
    await svc.crear('t1', 'c1', ADMIN, datos);
    expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
    await svc.crear('t1', 'c1', RECTOR, { ...datos, nombre: 'P4', orden: 4 });
    expect(prisma.periodoEvaluacion.create).toHaveBeenCalledTimes(2);
  });

  it('la lista cuenta en `boletas` solo las de sus alumnos; administración las cuenta todas', async () => {
    const { prisma, svc } = armar();
    const suya = await svc.listar('t1', 'c1', DIRECTOR);
    expect(suya.periodos).toHaveLength(2);
    expect(prisma.periodoEvaluacion.findMany.mock.calls[0][0].include).toEqual({
      _count: { select: { boletas: { where: { alumno: { OR: [{ nivel: { in: ['PRIMARIA'] } }] } } } } },
    });
    await svc.listar('t1', 'c1', ADMIN);
    expect(prisma.periodoEvaluacion.findMany.mock.calls[1][0].include).toEqual({
      _count: { select: { boletas: true } },
    });
    await svc.listar('t1', 'c1');
    expect(prisma.periodoEvaluacion.findMany.mock.calls[2][0].include).toEqual({
      _count: { select: { boletas: true } },
    });
  });

  it('sin nivel ni carrera la lista sigue siendo el calendario, pero con cero boletas', async () => {
    const { prisma, svc } = armar([]);
    await svc.listar('t1', 'c1', DIRECTOR);
    expect(prisma.periodoEvaluacion.findMany.mock.calls[0][0].include).toEqual({
      _count: { select: { boletas: { where: { alumno: { id: { in: [] } } } } } },
    });
  });
});

describe('promedio por materia: una dirección con nivel o carrera lo recibe con los cursos de sus grupos', () => {
  function armar(filas: unknown[] = NIVEL_PRIMARIA) {
    const prisma = {
      asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
      materia: { findFirst: jest.fn().mockResolvedValue({ id: 'm1', tenantId: 't1', nombre: 'Matemáticas' }) },
      curso: {
        findMany: jest.fn().mockResolvedValue([{ id: 'c1', nombre: 'Matemáticas', grupo: { id: 'g1', nombre: '3A' } }]),
      },
      calificacion: {
        findMany: jest.fn().mockResolvedValue([
          { valor: 8, cursoId: 'c1' },
          { valor: 10, cursoId: 'c1' },
        ]),
      },
    };
    return { prisma, svc: new MateriasService(prisma as never, {} as never) };
  }

  it('recorta los cursos por el alcance y calcula solo con ellos', async () => {
    const { prisma, svc } = armar();
    const r = await svc.promedioDelPlantel('t1', 'm1', undefined, DIRECTOR);
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      materiaId: 'm1',
      grupo: { OR: [{ nivel: { in: ['PRIMARIA'] } }] },
    });
    expect(prisma.calificacion.findMany.mock.calls[0][0].where.cursoId).toEqual({ in: ['c1'] });
    expect(r).toMatchObject({ recortado: true, cursos: 1, calificaciones: 2, promedio: 9 });
  });

  it('una carrera recorta por programa', async () => {
    const { prisma, svc } = armar(CARRERA_ISC);
    await svc.promedioDelPlantel('t1', 'm1', undefined, DIRECTOR);
    expect(prisma.curso.findMany.mock.calls[0][0].where.grupo).toEqual({ OR: [{ programaId: { in: ['prog-isc'] } }] });
  });

  it('sin cursos en su recorte no cuenta nada ni dice si otros niveles la dan', async () => {
    const { prisma, svc } = armar();
    prisma.curso.findMany.mockResolvedValue([]);
    const r = await svc.promedioDelPlantel('t1', 'm1', undefined, DIRECTOR);
    expect(r).toMatchObject({ cursos: 0, calificaciones: 0, promedio: null, porGrupo: [], recortado: true });
    expect(prisma.calificacion.findMany).not.toHaveBeenCalled();
  });

  it('sin nivel ni carrera, 403 que dice a quién pedirlos y no lee calificaciones', async () => {
    const { prisma, svc } = armar([]);
    await expect(svc.promedioDelPlantel('t1', 'm1', undefined, DIRECTOR)).rejects.toThrow(
      MENSAJE_DIRECCION_SIN_ALCANCE,
    );
    expect(prisma.calificacion.findMany).not.toHaveBeenCalled();
  });

  it('administración y rectoría reciben el promedio de todo el plantel', async () => {
    const { prisma, svc } = armar();
    for (const quien of [ADMIN, RECTOR]) {
      const r = await svc.promedioDelPlantel('t1', 'm1', '2026-T1', quien);
      expect(r).toMatchObject({ recortado: false });
    }
    expect(prisma.curso.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', materiaId: 'm1' });
    expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });
});
