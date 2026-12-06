import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Reflector } from '@nestjs/core';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import { CLAVE_AUDITAR } from '../auditoria/decoradores/auditar.decorator';
import { sanear } from '../auditoria/redact';
import { FamiliasController } from './familias.controller';
import { FamiliasService } from './familias.service';

/**
 * `FamiliasService` sincroniza el espejo `Persona.consintioBiometricos` al
 * desvincular o al quitarle la facultad a un tutor. Aquí solo hace falta que
 * exista: lo que hace de verdad se prueba en `consentimiento`.
 */
function consentimientosFalsos() {
  return {
    sincronizarEspejoBiometrico: jest.fn().mockResolvedValue(false),
    sincronizarCuentaAlumno: jest.fn().mockResolvedValue(false),
  };
}

describe('FamiliasService — alta de tutores', () => {
  function armar() {
    const prisma = {
      familia: { findFirst: jest.fn(), create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
      usuario: { findUnique: jest.fn(), create: jest.fn() },
      tutor: { findUnique: jest.fn(), create: jest.fn(), findFirst: jest.fn() },
      alumno: { findFirst: jest.fn() },
      relacionTutorAlumno: { create: jest.fn() },
    // El buscador pliega acentos con SQL crudo: Prisma no sabe hacerlo.
    // Ver `dominio/busqueda.ts`.
    $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
    return { prisma, svc: new FamiliasService(prisma as never, consentimientosFalsos() as never) };
  }

  const dto = {
    nombre: 'Ana López',
    email: 'ana@colegio.mx',
    telefono: '5550001111',
    password: 'temporal123',
  };

  it('no crea TUTOR si la familia es de otro tenant', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue(null);

    await expect(svc.crearTutor('t1', 'fam-ajena', dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.familia.findFirst).toHaveBeenCalledWith({
      where: { id: 'fam-ajena', tenantId: 't1' },
    });
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.tutor.create).not.toHaveBeenCalled();
  });

  it('rechaza correo duplicado (Usuario)', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue({ id: 'u-existente', email: 'ana@colegio.mx' });

    await expect(svc.crearTutor('t1', 'fam1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.tutor.create).not.toHaveBeenCalled();
  });

  it('rechaza correo duplicado (Tutor del plantel)', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue({ id: 'tut-existente', email: 'ana@colegio.mx' });

    await expect(svc.crearTutor('t1', 'fam1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('el Usuario TUTOR nace con el tenantId de la ruta, no de otro plantel', async () => {
    const { prisma, svc } = armar();
    prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1' });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue(null);
    prisma.tutor.create.mockResolvedValue({
      id: 'tut1',
      tenantId: 't1',
      familiaId: 'fam1',
      nombre: dto.nombre,
      email: 'ana@colegio.mx',
    });
    prisma.usuario.create.mockResolvedValue({
      id: 'u1',
      email: 'ana@colegio.mx',
      nombre: dto.nombre,
      rol: 'TUTOR',
      activo: true,
      tenantId: 't1',
      tutorId: 'tut1',
    });

    const r = await svc.crearTutor('t1', 'fam1', dto);

    expect(prisma.usuario.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rol: 'TUTOR',
          tenantId: 't1',
          tutorId: 'tut1',
          email: 'ana@colegio.mx',
        }),
      }),
    );
    expect(r.usuario.tenantId).toBe('t1');
    expect(r.usuario).not.toHaveProperty('passwordHash');
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   Acceso al portal de un tutor que YA existe — el agujero de 231 de 232
   ══════════════════════════════════════════════════════════════════════════ */

function armarPadron() {
  const prisma = {
    // El buscador pliega acentos con SQL crudo: Prisma no sabe hacerlo.
    $queryRaw: jest.fn().mockResolvedValue([]),
    familia: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn(), update: jest.fn() },
    usuario: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
    tokenAcceso: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    tutor: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn(), delete: jest.fn() },
    alumno: { findFirst: jest.fn() },
    relacionTutorAlumno: {
      create: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    consentimiento: { count: jest.fn().mockResolvedValue(0) },
    solicitudArco: { count: jest.fn().mockResolvedValue(0) },
    notificacion: { count: jest.fn().mockResolvedValue(0) },
    comentarioTarea: { count: jest.fn().mockResolvedValue(0) },
    conversacion: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) => fn(prisma));
  prisma.familia.findFirst.mockResolvedValue({ id: 'fam1', tenantId: 't1', nombre: 'Familia Reyes' });
  return { prisma, svc: new FamiliasService(prisma as never, consentimientosFalsos() as never) };
}

const CLAVE = 'ContrasenaTemporal.2026';

describe('FamiliasService — abrir el portal a un tutor existente', () => {
  it('404 si el tutor no es de esa familia (no se filtra por id suelto)', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue(null);

    await expect(
      svc.abrirAccesoPortal('t1', 'fam1', 'tut-ajeno', { password: CLAVE }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.tutor.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'tut-ajeno', tenantId: 't1', familiaId: 'fam1' } }),
    );
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('crea la cuenta con rol TUTOR, bcrypt y el tutorId del expediente; nunca devuelve la clave', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      tenantId: 't1',
      familiaId: 'fam1',
      nombre: 'Ana López',
      email: 'ana@colegio.mx',
      usuario: null,
    });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue(null);
    prisma.relacionTutorAlumno.count.mockResolvedValue(2);
    prisma.usuario.create.mockImplementation(async ({ data }: never) => ({
      id: 'u9',
      email: (data as { email: string }).email,
      nombre: (data as { nombre: string }).nombre,
      rol: 'TUTOR',
      activo: true,
      tenantId: 't1',
      tutorId: 'tut1',
      ultimoAcceso: null,
    }));

    const r = await svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE });

    const datos = prisma.usuario.create.mock.calls[0][0].data;
    expect(datos).toEqual(
      expect.objectContaining({ rol: 'TUTOR', tenantId: 't1', tutorId: 'tut1', email: 'ana@colegio.mx' }),
    );
    // La contraseña queda hasheada, y el hash no es la contraseña.
    expect(datos.passwordHash).not.toBe(CLAVE);
    expect(await bcrypt.compare(CLAVE, datos.passwordHash)).toBe(true);

    expect(r.estado).toBe('CREADA');
    expect(r.advertencia).toBeNull();
    expect(r.alumnosVinculados).toBe(2);
    // Ni la contraseña ni el hash salen en la respuesta.
    expect(JSON.stringify(r)).not.toContain(CLAVE);
    expect(JSON.stringify(r)).not.toContain('passwordHash');
  });

  it('deja entrar al tutor sin hijos vinculados, pero lo avisa', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      tenantId: 't1',
      familiaId: 'fam1',
      nombre: 'Ana',
      email: 'ana@colegio.mx',
      usuario: null,
    });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue(null);
    prisma.relacionTutorAlumno.count.mockResolvedValue(0);
    prisma.usuario.create.mockResolvedValue({ id: 'u9', rol: 'TUTOR', activo: true });

    const r = await svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE });

    expect(r.estado).toBe('CREADA');
    expect(r.alumnosVinculados).toBe(0);
    expect(r.advertencia).toMatch(/no tiene hijos vinculados/i);
  });

  it('409 si el tutor ya tiene cuenta activa (reponer contraseña es otra ruta)', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'ana@colegio.mx',
      usuario: { id: 'u1', activo: true },
    });

    await expect(
      svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('reactiva la cuenta apagada y le pone contraseña nueva', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'ana@colegio.mx',
      usuario: { id: 'u1', activo: false },
    });
    prisma.usuario.update.mockResolvedValue({ id: 'u1', activo: true, rol: 'TUTOR' });

    const r = await svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE });

    expect(r.estado).toBe('REACTIVADA');
    const datos = prisma.usuario.update.mock.calls[0][0].data;
    expect(datos.activo).toBe(true);
    expect(await bcrypt.compare(CLAVE, datos.passwordHash)).toBe(true);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('409 si el correo del expediente ya lo usa otra cuenta del sistema', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'ana@colegio.mx',
      nombre: 'Ana',
      usuario: null,
    });
    prisma.usuario.findUnique.mockResolvedValue({ id: 'u-de-otro', email: 'ana@colegio.mx' });

    await expect(
      svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('400 si el expediente no tiene correo: sin correo no hay con qué entrar', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: '   ', usuario: null });

    await expect(
      svc.abrirAccesoPortal('t1', 'fam1', 'tut1', { password: CLAVE }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reponer contraseña exige que la cuenta exista, y no la devuelve', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: 'a@b.mx', usuario: null });
    await expect(
      svc.reponerPasswordPortal('t1', 'fam1', 'tut1', { password: CLAVE }),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'a@b.mx',
      usuario: { id: 'u1', activo: true },
    });
    const r = await svc.reponerPasswordPortal('t1', 'fam1', 'tut1', { password: CLAVE });
    expect(r).toEqual({ ok: true, usuarioId: 'u1' });
    const datos = prisma.usuario.update.mock.calls[0][0].data;
    expect(await bcrypt.compare(CLAVE, datos.passwordHash)).toBe(true);
    // Reponer cierra las sesiones y los enlaces de invitación o recuperación que seguían vivos.
    expect(datos.sesionesValidasDesde).toBeInstanceOf(Date);
    expect(prisma.tokenAcceso.updateMany.mock.calls[0][0]).toMatchObject({
      where: { usuarioId: 'u1', usadoEn: null },
    });
  });

  it('revocar apaga la cuenta; no borra al tutor ni al usuario', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'a@b.mx',
      usuario: { id: 'u1', activo: true },
    });
    prisma.usuario.update.mockResolvedValue({ id: 'u1', activo: false, rol: 'TUTOR' });

    const r = await svc.revocarAccesoPortal('t1', 'fam1', 'tut1');

    expect(r.estado).toBe('REVOCADA');
    expect(prisma.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { activo: false } }),
    );
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
    expect(prisma.tutor.delete).not.toHaveBeenCalled();
  });
});

describe('FamiliasService — corregir y desvincular', () => {
  it('cambiar el correo del tutor cambia también con qué correo entra al portal', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'viejo@colegio.mx',
      nombre: 'Ana',
      usuario: { id: 'u1', activo: true },
    });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.tutor.findUnique.mockResolvedValue(null);
    prisma.tutor.update.mockResolvedValue({ id: 'tut1', email: 'nuevo@colegio.mx' });
    prisma.usuario.update.mockResolvedValue({ id: 'u1', email: 'nuevo@colegio.mx' });

    const r = await svc.actualizarTutor('t1', 'fam1', 'tut1', { email: 'Nuevo@Colegio.MX' });

    expect(prisma.tutor.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { email: 'nuevo@colegio.mx' } }),
    );
    expect(prisma.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { email: 'nuevo@colegio.mx' } }),
    );
    expect(r.correoDeAccesoCambio).toBe(true);
    expect(r.correoAnterior).toBe('viejo@colegio.mx');
  });

  it('no permite mudar el correo a uno ya tomado por otra cuenta', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'viejo@colegio.mx',
      usuario: { id: 'u1', activo: true },
    });
    prisma.usuario.findUnique.mockResolvedValue({ id: 'u-otro' });

    await expect(
      svc.actualizarTutor('t1', 'fam1', 'tut1', { email: 'ocupado@colegio.mx' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.tutor.update).not.toHaveBeenCalled();
  });

  it('desvincular borra el vínculo, deja al tutor en pie y dice cuántos consentimientos quedan sin efecto', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: 'a@b.mx', usuario: null });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue({
      id: 'rel1',
      tutorId: 'tut1',
      alumnoId: 'al1',
      parentesco: 'Madre',
      alumno: { tenantId: 't1' },
    });
    prisma.consentimiento.count.mockResolvedValue(1);

    const r = await svc.desvincularAlumno('t1', 'fam1', 'tut1', 'al1');

    expect(prisma.relacionTutorAlumno.delete).toHaveBeenCalledWith({ where: { id: 'rel1' } });
    expect(prisma.tutor.delete).not.toHaveBeenCalled();
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      desvinculado: true,
      tutorId: 'tut1',
      alumnoId: 'al1',
      parentesco: 'Madre',
      consentimientosSinEfecto: 1,
    });
  });

  it('no desvincula una relación de otro plantel aunque el id exista', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: 'a@b.mx', usuario: null });
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue({
      id: 'rel1',
      alumno: { tenantId: 'OTRO' },
    });

    await expect(
      svc.desvincularAlumno('t1', 'fam1', 'tut1', 'al1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.relacionTutorAlumno.delete).not.toHaveBeenCalled();
  });

  it('no borra a un adulto con historia: dice qué lo impide', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: 'a@b.mx', usuario: null });
    prisma.relacionTutorAlumno.count.mockResolvedValue(2);
    prisma.consentimiento.count.mockResolvedValue(1);

    await expect(svc.eliminarTutor('t1', 'fam1', 'tut1')).rejects.toThrow(
      /2 alumno\(s\) vinculado\(s\).*1 consentimiento/s,
    );
    expect(prisma.tutor.delete).not.toHaveBeenCalled();
  });

  it('no borra a un adulto con conversaciones con maestros: los mensajes directos no se borran', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tut1', email: 'a@b.mx', usuario: null });
    prisma.conversacion.count.mockResolvedValue(1);

    await expect(svc.eliminarTutor('t1', 'fam1', 'tut1')).rejects.toThrow(/1 conversación\(es\) con maestros/);
    expect(prisma.conversacion.count).toHaveBeenCalledWith({ where: { tenantId: 't1', tutorId: 'tut1' } });
    expect(prisma.tutor.delete).not.toHaveBeenCalled();
  });

  it('tampoco borra a quien ya entró al portal alguna vez', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'a@b.mx',
      usuario: { id: 'u1', activo: false, ultimoAcceso: new Date('2026-09-01') },
    });

    await expect(svc.eliminarTutor('t1', 'fam1', 'tut1')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.tutor.delete).not.toHaveBeenCalled();
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });

  it('sí borra el alta recién equivocada, con su cuenta sin estrenar', async () => {
    const { prisma, svc } = armarPadron();
    prisma.tutor.findFirst.mockResolvedValue({
      id: 'tut1',
      email: 'typo@colegio.mx',
      usuario: { id: 'u1', activo: true, ultimoAcceso: null },
    });

    const r = await svc.eliminarTutor('t1', 'fam1', 'tut1');

    expect(prisma.usuario.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
    expect(prisma.tutor.delete).toHaveBeenCalledWith({ where: { id: 'tut1' } });
    expect(r).toEqual({ eliminado: true, tutorId: 'tut1', cuentaEliminada: true });
  });
});

describe('FamiliasService — paginar sin romper a quien ya consume', () => {
  it('sin parámetros devuelve el arreglo de siempre y no cuenta de más', async () => {
    const { prisma, svc } = armarPadron();
    prisma.familia.findMany.mockResolvedValue([{ id: 'f1' }, { id: 'f2' }]);

    const r = await svc.listar('t1');

    expect(Array.isArray(r)).toBe(true);
    expect(prisma.familia.count).not.toHaveBeenCalled();
    expect(prisma.familia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(prisma.familia.findMany.mock.calls[0][0]).not.toHaveProperty('take');
  });

  it('con porPagina devuelve el sobre con el total, que es lo que necesita el paginador', async () => {
    const { prisma, svc } = armarPadron();
    prisma.familia.count.mockResolvedValue(138);
    prisma.familia.findMany.mockResolvedValue([{ id: 'f1' }]);

    const r = (await svc.listar('t1', { porPagina: 25, pagina: 3 })) as {
      total: number;
      pagina: number;
      porPagina: number;
      lista: unknown[];
    };

    expect(r.total).toBe(138);
    expect(r.pagina).toBe(3);
    expect(r.porPagina).toBe(25);
    expect(prisma.familia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 50, take: 25 }),
    );
  });

  it('filtrar sin paginar NO cambia la forma: sigue siendo un arreglo', async () => {
    const { prisma, svc } = armarPadron();
    prisma.familia.findMany.mockResolvedValue([]);

    const r = await svc.listar('t1', { q: 'reyes' });

    expect(Array.isArray(r)).toBe(true);
    expect(prisma.familia.count).not.toHaveBeenCalled();
  });

  it('?sinPortal=true pregunta por los adultos sin cuenta o con la cuenta apagada', async () => {
    const { prisma, svc } = armarPadron();
    prisma.familia.findMany.mockResolvedValue([]);

    await svc.listar('t1', { sinPortal: true });

    const where = prisma.familia.findMany.mock.calls[0][0].where;
    expect(where.tutores.some.OR).toEqual([
      { usuario: { is: null } },
      { usuario: { is: { activo: false } } },
    ]);
  });
});

describe('FamiliasController — a quién se le abre la puerta', () => {
  const reflector = new Reflector();
  const rolesDe = (metodo: keyof FamiliasController) =>
    reflector.get<string[]>(CLAVE_ROLES, FamiliasController.prototype[metodo] as never) ??
    reflector.get<string[]>(CLAVE_ROLES, FamiliasController);

  const NUEVOS: Array<keyof FamiliasController> = [
    'abrirAccesoPortal',
    'reponerPasswordPortal',
    'revocarAccesoPortal',
    'actualizarTutor',
    'eliminarTutor',
    'actualizar',
    'actualizarRelacion',
    'desvincular',
  ];

  it('ningún endpoint nuevo se abre a TUTOR ni a RECEPCION', () => {
    for (const metodo of NUEVOS) {
      expect(rolesDe(metodo)).not.toContain('TUTOR');
      expect(rolesDe(metodo)).not.toContain('RECEPCION');
    }
  });

  it('el acceso al portal lo dan los mismos roles que ya daban de alta un tutor', () => {
    const alta = rolesDe('crearTutor');
    for (const metodo of ['abrirAccesoPortal', 'reponerPasswordPortal', 'revocarAccesoPortal'] as const) {
      expect(rolesDe(metodo)).toEqual(alta);
    }
  });

  it('operación (caseta) ya no crea ni borra tutores ni repone contraseñas (Adam, 04-12-2026)', () => {
    expect(rolesDe('crearTutor')).not.toContain('OPERADOR');
    expect(rolesDe('eliminarTutor')).not.toContain('OPERADOR');
    expect(rolesDe('eliminarTutor')).toEqual(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
  });

  it('la contraseña temporal no acaba escrita en la bitácora', () => {
    // El interceptor guarda `detalle.body` tal cual llega, saneado. El campo
    // se llama `password` justo para que `redact.ts` lo tape por nombre; si
    // alguien lo renombra a `clave` o `passwordTemporal`, esto se pone rojo.
    const detalle = sanear({
      params: { tenantId: 't1', familiaId: 'fam1', tutorId: 'tut1' },
      body: { password: CLAVE },
    }) as { body: { password: string } };

    expect(detalle.body.password).toBe('[oculto]');
    expect(JSON.stringify(detalle)).not.toContain(CLAVE);
  });

  it('las acciones de credencial y de borrado llevan nombre estable en la bitácora', () => {
    const accion = (metodo: keyof FamiliasController) =>
      reflector.get<string>(CLAVE_AUDITAR, FamiliasController.prototype[metodo] as never);

    expect(accion('abrirAccesoPortal')).toBe('familias.acceso-portal-abrir');
    expect(accion('reponerPasswordPortal')).toBe('familias.acceso-portal-password');
    expect(accion('revocarAccesoPortal')).toBe('familias.acceso-portal-revocar');
    expect(accion('eliminarTutor')).toBe('familias.eliminar-tutor');
    expect(accion('desvincular')).toBe('familias.desvincular');
  });
});
