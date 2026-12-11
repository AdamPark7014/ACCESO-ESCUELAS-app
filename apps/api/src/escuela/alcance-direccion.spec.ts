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
import { FamiliasService } from './familias.service';
import { InasistenciaService } from './inasistencia.service';
import { JustificantesService } from './justificantes.service';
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


