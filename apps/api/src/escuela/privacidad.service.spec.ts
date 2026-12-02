import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PrivacidadService } from './privacidad.service';

function actor(parcial: Partial<UsuarioActual> & Pick<UsuarioActual, 'id' | 'rol'>): UsuarioActual {
  return {
    email: 'a@b.c',
    nombre: 'Test',
    tenantId: 't1',
    tutorId: null,
    ...parcial,
  };
}

function prismaBase() {
  const base = armarBase();
  base.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(base.tx),
  );
  return base;
}

function armarBase() {
  return {
    solicitudArco: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    relacionTutorAlumno: { findFirst: jest.fn() },
    alumno: { findFirst: jest.fn() },
    consentimiento: { count: jest.fn(), findMany: jest.fn() },
    avisoPrivacidad: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    asistenciaMarcaje: { count: jest.fn() },
    cargoPlataforma: { count: jest.fn() },
    cargoFamilia: { count: jest.fn().mockResolvedValue(0) },
    nivelAccesoAsignacion: { count: jest.fn() },
    constanciaCancelacion: { create: jest.fn() },
    persona: { delete: jest.fn() },
    tx: {
      constanciaCancelacion: { create: jest.fn() },
      usuario: { updateMany: jest.fn() },
      tokenAcceso: { deleteMany: jest.fn() },
      cargoFamilia: { count: jest.fn().mockResolvedValue(0), deleteMany: jest.fn() },
      alumno: { delete: jest.fn() },
      persona: { delete: jest.fn() },
      solicitudArco: { update: jest.fn() },
    },
    $transaction: jest.fn(),
  };
}

describe('PrivacidadService', () => {
  it('TUTOR presenta ARCO solo por hijo vinculado', async () => {
    const prisma = prismaBase();
    prisma.relacionTutorAlumno.findFirst.mockResolvedValue({ tutorId: 'tut-1', alumnoId: 'al-1' });
    prisma.solicitudArco.create.mockResolvedValue({
      id: 's1',
      tipo: 'ACCESO',
      estado: 'RECIBIDA',
      recibidaEn: new Date('2026-09-01T12:00:00Z'),
    });
    const hct = { api: { borrarPersona: jest.fn() } };
    const svc = new PrivacidadService(prisma as never, hct as never);

    const out = await svc.presentar('t1', actor({ id: 'u1', rol: 'TUTOR', tutorId: 'tut-1' }), {
      alumnoId: 'al-1',
      tipo: 'ACCESO',
    });

    expect(out.estado).toBe('RECIBIDA');
    expect(out.reloj).toBeDefined();
    expect(prisma.solicitudArco.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tutorId: 'tut-1',
          alumnoId: 'al-1',
          tipo: 'ACCESO',
          estado: 'RECIBIDA',
        }),
      }),
    );
  });

  it('TUTOR no presenta por alumno ajeno', async () => {
    const prisma = prismaBase();
    prisma.relacionTutorAlumno.findFirst.mockResolvedValue(null);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    await expect(
      svc.presentar('t1', actor({ id: 'u1', rol: 'TUTOR', tutorId: 'tut-1' }), {
        alumnoId: 'al-x',
        tipo: 'ACCESO',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('tramite / resolver / ejecutar ACCESO (staff)', async () => {
    const prisma = prismaBase();
    const admin = actor({ id: 'admin', rol: 'ADMIN' });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'RECIBIDA',
      respondidaEn: null,
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'EN_TRAMITE' });

    await expect(svc.marcarEnTramite('t1', admin, 's1')).resolves.toEqual(
      expect.objectContaining({ estado: 'EN_TRAMITE' }),
    );

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'EN_TRAMITE',
      respondidaEn: null,
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'CONCEDIDA' });
    await expect(svc.resolver('t1', admin, 's1', { concedida: true })).resolves.toEqual(
      expect.objectContaining({ estado: 'CONCEDIDA' }),
    );

    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      tenantId: 't1',
      tipo: 'ACCESO',
      estado: 'CONCEDIDA',
      respondidaEn: new Date(),
      prorrogaUsada: false,
      ejecutadaEn: null,
      recibidaEn: new Date(),
    });
    prisma.solicitudArco.update.mockResolvedValue({ id: 's1', estado: 'EJECUTADA' });
    await expect(svc.ejecutar('t1', admin, 's1')).resolves.toEqual(
      expect.objectContaining({ estado: 'EJECUTADA' }),
    );
  });

  it('TUTOR no puede resolver', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      estado: 'RECIBIDA',
      respondidaEn: null,
    });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.resolver('t1', actor({ id: 'u', rol: 'TUTOR', tutorId: 't' }), 's1', {
        concedida: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('ejecutar CANCELACION borra local y tolera fallo HCT', async () => {
    const prisma = prismaBase();
    const admin = actor({ id: 'admin', rol: 'DIRECTOR' });
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's-c',
      tenantId: 't1',
      tipo: 'CANCELACION',
      estado: 'CONCEDIDA',
      ejecutadaEn: null,
      alumnoId: 'al-1',
      respondidaEn: new Date(),
      prorrogaUsada: false,
      recibidaEn: new Date(),
    });
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'al-1',
      personaId: 'per-1',
      persona: { hctPersonId: 'hct-1' },
    });
    prisma.consentimiento.count.mockResolvedValue(1);
    prisma.asistenciaMarcaje.count.mockResolvedValue(2);
    prisma.cargoPlataforma.count.mockResolvedValue(0);
    prisma.nivelAccesoAsignacion.count.mockResolvedValue(0);

    const borrarPersona = jest.fn().mockRejectedValue(new Error('HCT caído'));
    const svc = new PrivacidadService(prisma as never, { api: { borrarPersona } } as never);

    const out = await svc.ejecutarCancelacion('t1', admin, 's-c');

    expect(borrarPersona).toHaveBeenCalledWith('hct-1');
    expect(out.estado).toBe('EJECUTADA');
    // CUENTAS-F1 — la cuenta propia del alumno se apaga y se anonimiza, y sus enlaces se borran.
    expect(prisma.tx.usuario.updateMany).toHaveBeenCalledWith({
      where: { alumnoId: 'al-1' },
      data: expect.objectContaining({
        activo: false,
        nombre: 'Cuenta cancelada (ARCO)',
        passwordHash: '!',
      }),
    });
    expect(prisma.tx.tokenAcceso.deleteMany).toHaveBeenCalled();
    expect(out.hctBorrado).toBe(false);
    expect(out.hctError).toMatch(/HCT caído/);
    expect(out.inventario.photoData).toBe(0);
    expect(out.huellaSha256).toHaveLength(64);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('cargar inexistente → NotFound', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue(null);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.marcarEnTramite('t1', actor({ id: 'a', rol: 'ADMIN' }), 'nope'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('prorroga doble falla', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's1',
      estado: 'EN_TRAMITE',
      respondidaEn: null,
      prorrogaUsada: true,
      recibidaEn: new Date(),
    });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.prorrogar('t1', actor({ id: 'a', rol: 'ADMIN' }), 's1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  /* ── El aviso de privacidad del colegio ────────────────────────────────
     No es el descargo de la plataforma. Es el documento que el papá lee
     antes de autorizar el rostro de su hijo, y hasta ahora no había forma
     de leerlo pese a que cada firma le sella el hash. */

  const AVISO_LARGO = 'Aviso de privacidad del Colegio. '.repeat(12);

  function conAviso(prisma: ReturnType<typeof prismaBase>, hash = 'hash-v1') {
    prisma.avisoPrivacidad.findFirst.mockResolvedValue({
      version: '1',
      hash,
      cuerpo: AVISO_LARGO,
      publicadoEn: new Date('2026-08-01T00:00:00Z'),
    });
    return prisma;
  }

  it('sin aviso publicado no se finge que lo hay: 404 con motivo', async () => {
    const prisma = prismaBase();
    prisma.avisoPrivacidad.findFirst.mockResolvedValue(null);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(svc.avisoVigente('t1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el impacto separa las firmas al día de las que quedaron viejas', async () => {
    const prisma = conAviso(prismaBase());
    prisma.consentimiento.findMany.mockResolvedValue([
      { avisoHash: 'hash-v1', alumnoId: 'al-1' },
      { avisoHash: 'hash-v1', alumnoId: 'al-2' },
      { avisoHash: 'viejo', alumnoId: 'al-3' },
      { avisoHash: 'viejo', alumnoId: 'al-3' },
    ]);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    const out = await svc.impactoDeReconsentimiento('t1');

    expect(out.autorizaciones).toEqual({ total: 4, alDia: 2, desactualizadas: 2 });
    // Dos firmas viejas del MISMO menor son un solo niño al que llamar.
    expect(out.alumnosPorReconsentir).toBe(1);
    expect(out.alumnosSiSePublicaHoy).toBe(3);
  });

  it('publicar sin confirmar no escribe nada y devuelve a cuántos afecta', async () => {
    const prisma = conAviso(prismaBase());
    prisma.avisoPrivacidad.findUnique.mockResolvedValue(null);
    prisma.consentimiento.findMany.mockResolvedValue([
      { avisoHash: 'hash-v1', alumnoId: 'al-1' },
      { avisoHash: 'hash-v1', alumnoId: 'al-2' },
    ]);
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    await expect(
      svc.publicarAviso('t1', actor({ id: 'a', rol: 'DIRECTOR' }), {
        version: '2',
        cuerpo: AVISO_LARGO,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.avisoPrivacidad.create).not.toHaveBeenCalled();
    expect(prisma.avisoPrivacidad.updateMany).not.toHaveBeenCalled();
  });

  it('un texto de relleno no se publica: parecería cumplimiento sin serlo', async () => {
    const prisma = conAviso(prismaBase());
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.publicarAviso('t1', actor({ id: 'a', rol: 'ADMIN' }), {
        version: '2',
        cuerpo: 'aviso',
        confirmoReconsentimiento: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una versión no se reescribe: se publica otra', async () => {
    const prisma = conAviso(prismaBase());
    prisma.avisoPrivacidad.findUnique.mockResolvedValue({ id: 'av-1', version: '1' });
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);
    await expect(
      svc.publicarAviso('t1', actor({ id: 'a', rol: 'ADMIN' }), {
        version: '1',
        cuerpo: AVISO_LARGO,
        confirmoReconsentimiento: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('confirmado: apaga el anterior, sella el hash del cuerpo y dice el trabajo que deja', async () => {
    const prisma = conAviso(prismaBase());
    prisma.avisoPrivacidad.findUnique.mockResolvedValue(null);
    prisma.consentimiento.findMany.mockResolvedValue([
      { avisoHash: 'hash-v1', alumnoId: 'al-1' },
      { avisoHash: 'hash-v1', alumnoId: 'al-2' },
    ]);
    prisma.$transaction = jest.fn(async (ops: Promise<unknown>[]) => [
      undefined,
      { version: '2', hash: 'x', publicadoEn: new Date('2026-09-05T00:00:00Z') },
    ]) as never;
    const cuerpoNuevo = AVISO_LARGO + ' Segunda versión.';
    const svc = new PrivacidadService(prisma as never, { api: {} } as never);

    const out = await svc.publicarAviso('t1', actor({ id: 'a', rol: 'DIRECTOR' }), {
      version: '2',
      cuerpo: cuerpoNuevo,
      confirmoReconsentimiento: true,
    });

    // El hash sale del cuerpo, no de un campo que mande el cliente.
    const { createHash } = require('crypto');
    const esperado = createHash('sha256').update(cuerpoNuevo.trim()).digest('hex');
    expect(prisma.avisoPrivacidad.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ hash: esperado, vigente: true }) }),
    );
    expect(prisma.avisoPrivacidad.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { vigente: false } }),
    );
    expect(out.autorizacionesQueQuedaronDesactualizadas).toBe(2);
    expect(out.alumnosPorReconsentir).toBe(2);
  });

  it('la cancelación ARCO no borra a un alumno con pagos de colegiatura (obligación fiscal)', async () => {
    const prisma = prismaBase();
    prisma.solicitudArco.findFirst.mockResolvedValue({
      id: 's9',
      tipo: 'CANCELACION',
      estado: 'CONCEDIDA',
      alumnoId: 'al-1',
      tenantId: 't1',
    });
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'al-1',
      personaId: 'p-1',
      persona: { hctPersonId: 'h-1' },
    });
    prisma.cargoFamilia.count.mockResolvedValue(2);
    const hct = { api: { borrarPersona: jest.fn() } };
    const svc = new PrivacidadService(prisma as never, hct as never);
    await expect(svc.ejecutar('t1', actor({ id: 'u-adm', rol: 'ADMIN' }), 's9')).rejects.toThrow(
      'cinco años',
    );
    expect(hct.api.borrarPersona).not.toHaveBeenCalled();
  });
});
