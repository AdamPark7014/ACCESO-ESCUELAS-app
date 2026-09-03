import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NivelesService } from './niveles.service';
import { EnrolamientoService } from './enrolamiento.service';

function prismaMock(overrides: Record<string, unknown> = {}) {
  return {
    nivelAccesoLocal: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      create: jest.fn(),
    },
    nivelAccesoAsignacion: {
      upsert: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    alumno: {
      findFirst: jest.fn(),
    },
    ...overrides,
  };
}

function hctMock(api: Record<string, jest.Mock> = {}) {
  return {
    api: {
      nivelesDeAcceso: jest.fn(),
      asignarNivelAPersona: jest.fn().mockResolvedValue({}),
      quitarNivelAPersona: jest.fn().mockResolvedValue({}),
      modificarNivelDePersona: jest.fn().mockResolvedValue({}),
      altaRapidaPersona: jest.fn(),
      qrDePersona: jest.fn(),
      ...api,
    },
  };
}

describe('NivelesService', () => {
  it('listarHct llama accesslevel/list y normaliza accessLevelList', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    hct.api.nivelesDeAcceso.mockResolvedValue({
      accessLevelList: [{ accessLevelId: 'al-1', name: 'Turno mañana' }],
    });
    const svc = new NivelesService(prisma as never, hct as never);

    const out = await svc.listarHct();

    expect(hct.api.nivelesDeAcceso).toHaveBeenCalledWith(1, 100);
    expect(out).toEqual([{ accessLevelId: 'al-1', name: 'Turno mañana' }]);
  });

  it('espejar hace upsert de cada nivel HCT en NivelAccesoLocal', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    hct.api.nivelesDeAcceso.mockResolvedValue({
      accessLevelResponse: {
        accessLevelList: [{ accessLevelId: 'al-9', name: 'Edificio A' }],
      },
    });
    prisma.nivelAccesoLocal.upsert.mockResolvedValue({
      id: 'n1',
      hctAccessLevelId: 'al-9',
      nombre: 'Edificio A',
    });
    prisma.nivelAccesoLocal.findMany.mockResolvedValue([
      { id: 'n1', hctAccessLevelId: 'al-9', nombre: 'Edificio A' },
    ]);

    const svc = new NivelesService(prisma as never, hct as never);
    const out = await svc.espejar('tenant-1');

    expect(prisma.nivelAccesoLocal.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_hctAccessLevelId: { tenantId: 'tenant-1', hctAccessLevelId: 'al-9' },
        },
        create: expect.objectContaining({
          tenantId: 'tenant-1',
          hctAccessLevelId: 'al-9',
          nombre: 'Edificio A',
        }),
      }),
    );
    expect(out.upserts).toBe(1);
  });

  it('asignarAlumno usa personList README y upserta NivelAccesoAsignacion', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'a1',
      persona: { hctPersonId: 'p-hct-1' },
    });
    prisma.nivelAccesoLocal.findUnique.mockResolvedValue({
      id: 'nivel-local',
      hctAccessLevelId: 'al-1',
    });
    prisma.nivelAccesoAsignacion.upsert.mockResolvedValue({
      id: 'asig-1',
      alumnoId: 'a1',
      nivelId: 'nivel-local',
    });

    const svc = new NivelesService(prisma as never, hct as never);
    await svc.asignarAlumno('t1', 'a1', 'al-1');

    expect(hct.api.asignarNivelAPersona).toHaveBeenCalledWith({
      personList: [{ personId: 'p-hct-1', accessLevelIdList: ['al-1'] }],
    });
    expect(prisma.nivelAccesoAsignacion.upsert).toHaveBeenCalled();
  });

  it('quitarAlumno llama person/delete y borra asignación local', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'a1',
      persona: { hctPersonId: 'p-hct-1' },
    });
    prisma.nivelAccesoLocal.findUnique.mockResolvedValue({
      id: 'nivel-local',
      hctAccessLevelId: 'al-1',
    });

    const svc = new NivelesService(prisma as never, hct as never);
    const out = await svc.quitarAlumno('t1', 'a1', 'al-1');

    expect(hct.api.quitarNivelAPersona).toHaveBeenCalledWith({
      personList: [
        { personId: 'p-hct-1', accessLevelIdList: ['al-1'], deleteAll: false },
      ],
    });
    expect(out.borrado).toBe(1);
  });

  it('asignarAlumno falla si el alumno no tiene persona HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.alumno.findFirst.mockResolvedValue(null);
    const svc = new NivelesService(prisma as never, hct as never);

    await expect(svc.asignarAlumno('t1', 'a-x', 'al-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(hct.api.asignarNivelAPersona).not.toHaveBeenCalled();
  });
});

describe('EnrolamientoService — puerta de consentimiento', () => {
  it('bloquea enrolarRostro sin consentimiento (no llama HCT)', async () => {
    const consentimiento = {
      exigirEnrolamiento: jest
        .fn()
        .mockRejectedValue(new ForbiddenException({ error: 'consentimiento_requerido' })),
    };
    const hct = hctMock();
    const prisma = prismaMock();
    const svc = new EnrolamientoService(
      consentimiento as never,
      hct as never,
      prisma as never,
    );

    await expect(
      svc.enrolarRostro({
        tenantId: 't1',
        alumnoId: 'a1',
        personInfo: { firstName: 'Ana' },
        photoUrl: 'https://ejemplo/foto.jpg',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(consentimiento.exigirEnrolamiento).toHaveBeenCalledWith('t1', 'a1');
    expect(hct.api.altaRapidaPersona).not.toHaveBeenCalled();
  });

  it('qrDeAlumno pide HCT y no escribe el código en Prisma', async () => {
    const consentimiento = { exigirEnrolamiento: jest.fn() };
    const hct = hctMock();
    hct.api.qrDePersona.mockResolvedValue({ qrCodeData: 'BASE64_QR' });
    const prisma = prismaMock();
    prisma.alumno.findFirst.mockResolvedValue({
      id: 'a1',
      persona: { hctPersonId: 'p-9' },
    });

    const svc = new EnrolamientoService(
      consentimiento as never,
      hct as never,
      prisma as never,
    );
    const out = await svc.qrDeAlumno('t1', 'a1');

    expect(hct.api.qrDePersona).toHaveBeenCalledWith('p-9');
    expect(out.code).toBe('BASE64_QR');
    expect(out.noPersistir).toBe(true);
    expect(Object.keys(prisma)).not.toContain('qr');
  });
});
