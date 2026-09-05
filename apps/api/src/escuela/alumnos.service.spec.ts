import { ConflictException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import { AlumnosService } from './alumnos.service';
import { patronDeBusqueda } from './dominio/busqueda';
import { EscuelaController } from './escuela.controller';

function armar() {
  const prisma = {
    alumno: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn(), update: jest.fn(), create: jest.fn() },
    grupoEscolar: { findFirst: jest.fn() },
    familia: { findFirst: jest.fn() },
    // El buscador pliega acentos con SQL crudo: Prisma no sabe hacerlo y
    // «martinez» no encontraba a veinte Martínez. Ver `dominio/busqueda.ts`.
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  return { prisma, svc: new AlumnosService(prisma as never) };
}

describe('AlumnosService — paginar sin romper a quien ya consume', () => {
  it('sin parámetros devuelve el arreglo de siempre y no cuenta de más', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([{ id: 'a1' }]);

    const r = await svc.listar('t1');

    expect(Array.isArray(r)).toBe(true);
    expect(prisma.alumno.count).not.toHaveBeenCalled();
    expect(prisma.alumno.findMany.mock.calls[0][0]).not.toHaveProperty('take');
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
  });

  it('con pagina devuelve { total, pagina, porPagina, lista }', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.count.mockResolvedValue(202);
    prisma.alumno.findMany.mockResolvedValue([{ id: 'a1' }]);

    const r = (await svc.listar('t1', { pagina: 2, porPagina: 50 })) as { total: number };

    expect(r.total).toBe(202);
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 50, take: 50 }),
    );
  });

  it('el orden desempata por id: sin eso, paginar repite y se salta filas', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.listar('t1');

    expect(prisma.alumno.findMany.mock.calls[0][0].orderBy).toEqual([
      { creadoEn: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('los filtros viajan al servidor y la CURP se queda fuera del buscador', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([{ id: 'al-7' }, { id: 'al-9' }]);

    await svc.listar('t1', { q: 'reyes', grupoId: 'g1', nivel: 'PRIMARIA', activo: true });

    const where = prisma.alumno.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: 't1', grupoId: 'g1', nivel: 'PRIMARIA', activo: true });
    // El texto ya no viaja como `contains`: lo resuelve una consulta que
    // pliega acentos y devuelve identificadores.
    expect(where.id).toEqual({ in: ['al-7', 'al-9'] });
    // La CURP sigue fuera del buscador: es dato personal de un menor y cada
    // tecleo acabaría escrito en la bitácora.
    const sql = JSON.stringify(prisma.$queryRaw.mock.calls[0]);
    expect(sql).not.toMatch(/curp/i);
  });

  it('el comodín que teclea el usuario no trae el padrón entero', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([]);

    await svc.listar('t1', { q: '100%' });

    // El patrón viaja como parámetro; el `%` del usuario va escapado y el
    // único comodín vivo es el que ponemos nosotros a los lados.
    const parametros = prisma.$queryRaw.mock.calls[0].slice(1);
    // Se compara contra el propio escapador en vez de contra un literal:
    // así la prueba no repite las reglas de escape y no se puede desincronizar.
    expect(parametros).toContain(patronDeBusqueda('100%'));
  });

  it('?grupoId=sin-grupo trae a los que todavía no tienen grupo', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.listar('t1', { grupoId: 'sin-grupo' });

    expect(prisma.alumno.findMany.mock.calls[0][0].where.grupoId).toBeNull();
  });
});

describe('AlumnosService — corregir y dar de baja', () => {
  const alumno = {
    id: 'al1',
    tenantId: 't1',
    familiaId: 'fam1',
    activo: true,
    tutores: [{ tutor: { id: 'tut1', familiaId: 'fam1' } }],
  };

  it('no corrige un alumno de otro plantel', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(null);

    await expect(svc.actualizar('t1', 'al-ajeno', { nombre: 'X' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.alumno.update).not.toHaveBeenCalled();
  });

  it('el nombre se escribe en la Persona, que es donde vive', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(alumno);
    prisma.alumno.update.mockResolvedValue({});

    await svc.actualizar('t1', 'al1', { nombre: 'Luis Ángel Rodríguez' });

    expect(prisma.alumno.update.mock.calls[0][0].data).toEqual({
      persona: { update: { nombre: 'Luis Ángel Rodríguez' } },
    });
  });

  it('grupoId null lo deja sin grupo en vez de reventar', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(alumno);
    prisma.alumno.update.mockResolvedValue({});

    await svc.actualizar('t1', 'al1', { grupoId: null });

    expect(prisma.alumno.update.mock.calls[0][0].data).toEqual({ grupo: { disconnect: true } });
  });

  it('mover de familia con tutores viejos colgando es 409: verían a un menor que ya no es suyo', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(alumno);
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam2', tenantId: 't1' });

    await expect(svc.actualizar('t1', 'al1', { familiaId: 'fam2' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.alumno.update).not.toHaveBeenCalled();
  });

  it('mover de familia sí procede cuando ya no quedan vínculos con la anterior', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue({ ...alumno, tutores: [] });
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam2', tenantId: 't1' });
    prisma.alumno.update.mockResolvedValue({});

    await svc.actualizar('t1', 'al1', { familiaId: 'fam2' });

    expect(prisma.alumno.update.mock.calls[0][0].data).toEqual({
      familia: { connect: { id: 'fam2' } },
    });
  });

  it('la baja es lógica: activo=false, sin borrar la fila', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue(alumno);
    prisma.alumno.update.mockResolvedValue({});

    const r = await svc.darDeBaja('t1', 'al1');

    expect(prisma.alumno.update).toHaveBeenCalledWith({
      where: { id: 'al1' },
      data: { activo: false },
    });
    expect(r.estado).toBe('DE_BAJA');
  });

  it('dar de baja dos veces no rompe nada', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findFirst.mockResolvedValue({ ...alumno, activo: false });

    const r = await svc.darDeBaja('t1', 'al1');

    expect(r.estado).toBe('YA_DE_BAJA');
    expect(prisma.alumno.update).not.toHaveBeenCalled();
  });
});

describe('EscuelaController — el padrón sigue cerrado a la familia', () => {
  const reflector = new Reflector();
  const rolesDe = (metodo: keyof EscuelaController) =>
    reflector.get<string[]>(CLAVE_ROLES, EscuelaController.prototype[metodo] as never) ??
    reflector.get<string[]>(CLAVE_ROLES, EscuelaController);

  it('ni listar, ni corregir, ni dar de baja se abren a TUTOR', () => {
    for (const metodo of ['listarAlumnos', 'actualizarAlumno', 'darDeBajaAlumno'] as const) {
      expect(rolesDe(metodo)).not.toContain('TUTOR');
      expect(rolesDe(metodo)).not.toContain('RECEPCION');
    }
  });

  it('corregir y dar de baja son de dirección, igual que el alta', () => {
    expect(rolesDe('actualizarAlumno')).toEqual(rolesDe('crearAlumno'));
    expect(rolesDe('darDeBajaAlumno')).toEqual(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
  });
});
