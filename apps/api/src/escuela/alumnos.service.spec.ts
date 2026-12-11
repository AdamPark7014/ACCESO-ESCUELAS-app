import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import { AlumnosService } from './alumnos.service';
import { patronDeBusqueda } from './dominio/busqueda';
import { EscuelaController } from './escuela.controller';

function armar() {
  const prisma = {
    alumno: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    grupoEscolar: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    familia: { findFirst: jest.fn() },
    // El buscador pliega acentos con SQL crudo: Prisma no sabe hacerlo y
    // «martinez» no encontraba a veinte Martínez. Ver `dominio/busqueda.ts`.
    $queryRaw: jest.fn().mockResolvedValue([]),
    // El cobro sigue a la inscripción (bloque 4): sin ciclo vigente no hay plan que aplicar.
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    cargoFamilia: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    // Bloque 3: la regla de grupo fijo lee el grupo y ajusta las inscripciones en la misma transacción.
    curso: { findMany: jest.fn().mockResolvedValue([]) },
    inscripcionSeccion: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(prisma));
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

  it('?pendiente=sin-tutor corta en servidor (sin facultad de consentir)', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.listar('t1', { pendiente: 'sin-tutor' });

    expect(prisma.alumno.findMany.mock.calls[0][0].where.tutores).toEqual({
      none: { puedeConsentir: true },
    });
  });

  it('?pendiente=sin-autorizacion mira el espejo biométrico de Persona', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.listar('t1', { pendiente: 'sin-autorizacion' });

    expect(prisma.alumno.findMany.mock.calls[0][0].where.persona).toEqual({
      consintioBiometricos: false,
    });
  });

  it('resumen no trae fichas: solo cuenta y agrupa', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.count.mockResolvedValue(0);

    const r = await svc.resumen('t1');

    expect(r.total).toBe(0);
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
    expect(prisma.alumno.groupBy).toHaveBeenCalled();
  });

  it('rosterAsistencia selecciona solo lo del pase de lista', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.rosterAsistencia('t1');

    expect(prisma.alumno.findMany.mock.calls[0][0].select).toEqual({
      id: true,
      activo: true,
      nivel: true,
      grupoId: true,
      persona: { select: { id: true, nombre: true } },
      grupo: { select: { id: true, nombre: true } },
      // Solo para la bandera de alerta médica; la ficha no viaja (plan D, 04-12-2026).
      fichaMedica: { select: { alergias: true, padecimientos: true } },
    });
    expect(prisma.alumno.findMany.mock.calls[0][0]).not.toHaveProperty('include');
  });

  it('rosterAsistencia manda la bandera de alerta médica y no la ficha', async () => {
    const { prisma, svc } = armar();
    prisma.alumno.findMany.mockResolvedValue([
      { id: 'a1', fichaMedica: { alergias: [{ sustancia: 'Cacahuate', gravedad: 'GRAVE' }], padecimientos: '' } },
      { id: 'a2', fichaMedica: { alergias: [{ sustancia: 'Polvo', gravedad: 'LEVE' }], padecimientos: '' } },
      { id: 'a3', fichaMedica: null },
    ]);
    const r = (await svc.rosterAsistencia('t1')) as Array<Record<string, unknown>>;
    expect(r.map((x) => x.alertaMedica)).toEqual([true, false, false]);
    expect(r[0]).not.toHaveProperty('fichaMedica');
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

  describe('B-17: el grupo tiene que ser del nivel del alumno', () => {
    const primaria = { ...alumno, nivel: 'PRIMARIA' };
    const grupoDe = (nivel: string) => ({ id: 'g1', tenantId: 't1', nombre: 'Ing. en Sistemas', nivel });

    it('un alumno de primaria NO entra a un grupo de universidad: 400, sin tocar nada', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.findFirst.mockResolvedValue(primaria);
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupoDe('UNIVERSIDAD'));

      const intento = svc.actualizar('t1', 'al1', { grupoId: 'g1' });

      await expect(intento).rejects.toBeInstanceOf(BadRequestException);
      await expect(intento).rejects.toThrow(/es de universidad.*el alumno es de primaria/);
      expect(prisma.alumno.update).not.toHaveBeenCalled();
    });

    it('un grupo de su mismo nivel sí procede', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.findFirst.mockResolvedValue(primaria);
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupoDe('PRIMARIA'));
      prisma.alumno.update.mockResolvedValue({});

      await svc.actualizar('t1', 'al1', { grupoId: 'g1' });

      expect(prisma.alumno.update.mock.calls[0][0].data).toEqual({ grupo: { connect: { id: 'g1' } } });
    });

    it('si el mismo PATCH cambia el nivel, el grupo se compara con el nivel nuevo', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.findFirst.mockResolvedValue(primaria);
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupoDe('SECUNDARIA'));
      prisma.alumno.update.mockResolvedValue({});

      await svc.actualizar('t1', 'al1', { nivel: 'SECUNDARIA', grupoId: 'g1' });

      expect(prisma.alumno.update).toHaveBeenCalledTimes(1);
      // Y a la inversa: el grupo de primaria ya no le corresponde con el nivel nuevo.
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupoDe('PRIMARIA'));
      await expect(
        svc.actualizar('t1', 'al1', { nivel: 'SECUNDARIA', grupoId: 'g1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('el alta con grupo de otro nivel tampoco entra', async () => {
      const { prisma, svc } = armar();
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupoDe('UNIVERSIDAD'));

      await expect(
        svc.crear({
          tenantId: 't1',
          nombre: 'Ana',
          hctPersonId: 'h1',
          familiaId: 'fam1',
          grupoId: 'g1',
          nivel: 'PRIMARIA',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.alumno.create).not.toHaveBeenCalled();
    });

    it('el alta con un grupo que no es de este plantel es 404, no un error de la base', async () => {
      const { prisma, svc } = armar();
      prisma.grupoEscolar.findFirst.mockResolvedValue(null);

      await expect(
        svc.crear({
          tenantId: 't1',
          nombre: 'Ana',
          hctPersonId: 'h1',
          familiaId: 'fam1',
          grupoId: 'g-ajeno',
          nivel: 'PRIMARIA',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.grupoEscolar.findFirst.mock.calls[0][0].where).toEqual({
        id: 'g-ajeno',
        tenantId: 't1',
      });
    });

    it('el alta sin grupo no consulta ni valida nada de grupos', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.create.mockResolvedValue({});

      await svc.crear({
        tenantId: 't1',
        nombre: 'Ana',
        hctPersonId: 'h1',
        familiaId: 'fam1',
        nivel: 'PRIMARIA',
      });

      expect(prisma.grupoEscolar.findFirst).not.toHaveBeenCalled();
      expect(prisma.alumno.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('B-3: un grupo archivado no recibe a nadie y uno lleno tampoco', () => {
    const primaria = { ...alumno, nivel: 'PRIMARIA', grupoId: 'g0' };
    const grupo = (extra: Record<string, unknown> = {}) => ({
      id: 'g1',
      tenantId: 't1',
      nombre: '1o Primaria A',
      nivel: 'PRIMARIA',
      cupo: 2,
      archivadoEn: null,
      ...extra,
    });
    const altaEn = (svc: AlumnosService) =>
      svc.crear({ tenantId: 't1', nombre: 'Ana', hctPersonId: 'h1', familiaId: 'fam1', grupoId: 'g1', nivel: 'PRIMARIA' });

    it('un grupo archivado se rechaza en el alta y en la corrección, sin escribir', async () => {
      const { prisma, svc } = armar();
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupo({ archivadoEn: new Date() }));
      prisma.alumno.findFirst.mockResolvedValue(primaria);

      await expect(altaEn(svc)).rejects.toThrow(/archivado/);
      await expect(svc.actualizar('t1', 'al1', { grupoId: 'g1' })).rejects.toThrow(/archivado/);
      expect(prisma.alumno.create).not.toHaveBeenCalled();
      expect(prisma.alumno.update).not.toHaveBeenCalled();
    });

    it('con el cupo lleno es 409 y dice cuántos hay; las bajas no ocupan lugar', async () => {
      const { prisma, svc } = armar();
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupo());
      prisma.alumno.count.mockResolvedValue(2);

      const e = altaEn(svc);
      await expect(e).rejects.toBeInstanceOf(ConflictException);
      await expect(e).rejects.toThrow(/2 de 2/);
      expect(prisma.alumno.count.mock.calls[0][0].where).toEqual({ grupoId: 'g1', activo: true });
      expect(prisma.alumno.create).not.toHaveBeenCalled();
    });

    it('con lugar libre o sin cupo entra', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.create.mockResolvedValue({});
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupo());
      prisma.alumno.count.mockResolvedValue(1);
      await altaEn(svc);
      expect(prisma.alumno.create).toHaveBeenCalledTimes(1);

      prisma.grupoEscolar.findFirst.mockResolvedValue(grupo({ cupo: null }));
      prisma.alumno.count.mockClear();
      await altaEn(svc);
      expect(prisma.alumno.count).not.toHaveBeenCalled();
      expect(prisma.alumno.create).toHaveBeenCalledTimes(2);
    });

    it('cambiar a otro grupo lleno se rechaza; quedarse en su propio grupo lleno no ocupa un lugar nuevo', async () => {
      const { prisma, svc } = armar();
      prisma.alumno.update.mockResolvedValue({});
      prisma.alumno.count.mockResolvedValue(2);
      prisma.alumno.findFirst.mockResolvedValue(primaria);
      prisma.grupoEscolar.findFirst.mockResolvedValue(grupo());
      await expect(svc.actualizar('t1', 'al1', { grupoId: 'g1' })).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.alumno.update).not.toHaveBeenCalled();

      prisma.alumno.findFirst.mockResolvedValue({ ...primaria, grupoId: 'g1' });
      await svc.actualizar('t1', 'al1', { grupoId: 'g1' });
      expect(prisma.alumno.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('B-3: reactivar a un alumno dado de baja también ocupa un lugar', () => {
    const baja = { ...alumno, nivel: 'PRIMARIA', grupoId: 'g1', activo: false };
    const suyo = (extra: Record<string, unknown> = {}) => ({
      id: 'g1', tenantId: 't1', nombre: '1o Primaria A', nivel: 'PRIMARIA', cupo: 2, archivadoEn: null, ...extra,
    });

    it('con el grupo lleno o archivado no se reactiva, y no escribe', async () => {
      const lleno = armar();
      lleno.prisma.alumno.findFirst.mockResolvedValue(baja);
      lleno.prisma.grupoEscolar.findFirst.mockResolvedValue(suyo());
      lleno.prisma.alumno.count.mockResolvedValue(2);
      await expect(lleno.svc.actualizar('t1', 'al1', { activo: true })).rejects.toBeInstanceOf(ConflictException);
      // mandar su mismo grupo en el PATCH no es un pase libre
      await expect(lleno.svc.actualizar('t1', 'al1', { activo: true, grupoId: 'g1' })).rejects.toBeInstanceOf(ConflictException);
      expect(lleno.prisma.alumno.update).not.toHaveBeenCalled();

      const archivado = armar();
      archivado.prisma.alumno.findFirst.mockResolvedValue(baja);
      archivado.prisma.grupoEscolar.findFirst.mockResolvedValue(suyo({ archivadoEn: new Date() }));
      await expect(archivado.svc.actualizar('t1', 'al1', { activo: true })).rejects.toThrow(/archivado/);
      expect(archivado.prisma.alumno.update).not.toHaveBeenCalled();
    });

    it('con lugar libre se reactiva; dar de baja o editar a uno ya activo no mira el cupo', async () => {
      const libre = armar();
      libre.prisma.alumno.update.mockResolvedValue({});
      libre.prisma.alumno.findFirst.mockResolvedValue(baja);
      libre.prisma.grupoEscolar.findFirst.mockResolvedValue(suyo());
      libre.prisma.alumno.count.mockResolvedValue(1);
      await libre.svc.actualizar('t1', 'al1', { activo: true });
      expect(libre.prisma.alumno.update).toHaveBeenCalledTimes(1);

      const activo = armar();
      activo.prisma.alumno.update.mockResolvedValue({});
      activo.prisma.alumno.findFirst.mockResolvedValue({ ...baja, activo: true });
      activo.prisma.grupoEscolar.findFirst.mockResolvedValue(suyo());
      activo.prisma.alumno.count.mockResolvedValue(2);
      await activo.svc.actualizar('t1', 'al1', { activo: true, nombre: 'Ana María' });
      await activo.svc.actualizar('t1', 'al1', { activo: false });
      expect(activo.prisma.alumno.count).not.toHaveBeenCalled();
      expect(activo.prisma.alumno.update).toHaveBeenCalledTimes(2);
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
    // Bloque 4: en la misma transacción se cancelan los cargos futuros pendientes; los vencidos se quedan.
    const cancelar = prisma.cargoFamilia.updateMany.mock.calls[0][0];
    expect(cancelar.where).toMatchObject({ tenantId: 't1', alumnoId: 'al1', estado: 'PENDIENTE', venceEn: { gt: expect.any(Date) } });
    expect(cancelar.data).toEqual({ estado: 'CANCELADO', motivoCondonacion: 'Baja del alumno' });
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
