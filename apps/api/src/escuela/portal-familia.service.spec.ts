import { ForbiddenException } from '@nestjs/common';
import { PortalFamiliaService } from './portal-familia.service';
import type { UsuarioActual } from '../auth/tipos';

function tutor(parcial: Partial<UsuarioActual> = {}): UsuarioActual {
  return {
    id: 'u-tutor',
    email: 'tutor@acceso-escuelas.mx',
    nombre: 'Tutor Demo',
    rol: 'TUTOR',
    tenantId: 't1',
    tutorId: 'tutor-propio',
    ...parcial,
  };
}

describe('PortalFamiliaService — aislamiento de familia', () => {
  const prisma = {
    tutor: { findFirst: jest.fn() },
    alumno: { findMany: jest.fn() },
    relacionTutorAlumno: { findUnique: jest.fn() },
    consentimiento: { findMany: jest.fn(), findFirst: jest.fn() },
    notificacion: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  };
  const consentimiento = { otorgar: jest.fn(), revocar: jest.fn() };
  const avisos = { listarDeTutor: jest.fn(), marcarLeida: jest.fn() };
  const svc = new PortalFamiliaService(prisma as never, consentimiento as never, avisos as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tutor-propio', tenantId: 't1' });
  });

  it('TUTOR sin tutorId recibe 403', () => {
    expect(() => svc.resolverTutorId(tutor({ tutorId: null }))).toThrow(ForbiddenException);
  });

  it('TUTOR no puede pedir el tutorId de otra familia', () => {
    expect(() => svc.resolverTutorId(tutor(), 'tutor-ajeno')).toThrow(ForbiddenException);
  });

  it('TUTOR no ve ni consiente por un alumno de otra familia', async () => {
    prisma.relacionTutorAlumno.findUnique.mockResolvedValue(null);

    await expect(
      svc.exigirAlumnoDelTutor('t1', 'tutor-propio', 'alumno-ajeno'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      svc.otorgarConsentimiento('t1', tutor(), {
        alumnoId: 'alumno-ajeno',
        proposito: 'FACIAL_BIOMETRICO',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(consentimiento.otorgar).not.toHaveBeenCalled();
  });

  it('hijos solo consulta alumnos ligados al tutor autenticado', async () => {
    prisma.alumno.findMany.mockResolvedValue([{ id: 'a1' }]);

    const lista = await svc.hijos('t1', tutor());

    expect(lista).toEqual([{ id: 'a1' }]);
    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 't1',
          tutores: { some: { tutorId: 'tutor-propio' } },
        },
      }),
    );
  });

  it('ADMIN puede inspeccionar con ?tutorId=', async () => {
    prisma.tutor.findFirst.mockResolvedValue({ id: 'tutor-x', tenantId: 't1' });
    prisma.alumno.findMany.mockResolvedValue([]);

    await svc.hijos(
      't1',
      {
        id: 'u-admin',
        email: 'admin@x',
        nombre: 'Admin',
        rol: 'ADMIN',
        tenantId: 't1',
        tutorId: null,
      },
      'tutor-x',
    );

    expect(prisma.alumno.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', tutores: { some: { tutorId: 'tutor-x' } } },
      }),
    );
  });

  it('TUTOR revoca solo su consentimiento OTORGADO', async () => {
    prisma.consentimiento.findFirst.mockResolvedValue({
      id: 'c1',
      tenantId: 't1',
      tutorId: 'tutor-propio',
      estado: 'OTORGADO',
    });
    consentimiento.revocar.mockResolvedValue({ id: 'c1', estado: 'REVOCADO' });

    await expect(svc.revocarConsentimiento('t1', tutor(), 'c1')).resolves.toEqual(
      expect.objectContaining({ estado: 'REVOCADO' }),
    );
    expect(consentimiento.revocar).toHaveBeenCalledWith('c1');
  });

  it('TUTOR no revoca consentimiento de otra familia', async () => {
    prisma.consentimiento.findFirst.mockResolvedValue({
      id: 'c-ajeno',
      tenantId: 't1',
      tutorId: 'otro',
      estado: 'OTORGADO',
    });
    await expect(svc.revocarConsentimiento('t1', tutor(), 'c-ajeno')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(consentimiento.revocar).not.toHaveBeenCalled();
  });
});
