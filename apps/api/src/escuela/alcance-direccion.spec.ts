import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import {
  alcanceDeLaDireccion,
  dondeAlumno,
  dondeGrupo,
  exigirAlumnoIdEnAlcance,
  exigirAlumnosIdsEnAlcance,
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

  it('un nivel recorta por Alumno.nivel y una carrera por la carrera de su grupo', () => {
    expect(dondeAlumno({ tipo: 'RECORTADO', niveles: ['PRIMARIA'], programaIds: [] })).toEqual({
      OR: [{ nivel: { in: ['PRIMARIA'] } }],
    });
    expect(dondeAlumno({ tipo: 'RECORTADO', niveles: [], programaIds: ['p1'] })).toEqual({
      OR: [{ grupo: { is: { programaId: { in: ['p1'] } } } }],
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
      OR: [{ grupo: { is: { programaId: { in: ['prog-isc'] } } } }],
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
