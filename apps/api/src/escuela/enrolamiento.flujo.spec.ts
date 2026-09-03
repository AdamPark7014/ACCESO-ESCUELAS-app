import { ForbiddenException } from '@nestjs/common';
import { ConsentimientoService } from './consentimiento.service';
import { EnrolamientoService } from './enrolamiento.service';

/**
 * Flujo integración (Prisma + HCT mockeados): consentimiento facial → enrolar.
 * Usa los servicios reales; no hay red ni BD.
 */

const TENANT = 't1';
const ALUMNO = 'alumno-1';
const TUTOR = 'tutor-1';
const PERSONA = 'persona-1';
const AVISO = {
  id: 'aviso-1',
  tenantId: TENANT,
  vigente: true,
  hash: 'aviso-v1',
  publicadoEn: new Date('2026-01-01T00:00:00.000Z'),
};

type ConsentRow = {
  id: string;
  tenantId: string;
  alumnoId: string;
  tutorId: string;
  avisoId: string;
  avisoHash: string;
  proposito: string;
  medio: string;
  estado: string;
  revocadoEn: Date | null;
};

function armarPrisma(store: { consentimientos: ConsentRow[] }) {
  return {
    avisoPrivacidad: {
      findFirst: jest.fn().mockResolvedValue(AVISO),
    },
    relacionTutorAlumno: {
      findUnique: jest.fn().mockResolvedValue({
        tutorId: TUTOR,
        alumnoId: ALUMNO,
        puedeConsentir: true,
      }),
    },
    consentimiento: {
      create: jest.fn().mockImplementation(async ({ data }: { data: Omit<ConsentRow, 'id' | 'revocadoEn'> }) => {
        const row: ConsentRow = {
          id: `c-${store.consentimientos.length + 1}`,
          ...data,
          revocadoEn: null,
        };
        store.consentimientos.push(row);
        return row;
      }),
      findMany: jest.fn().mockImplementation(async ({ where }: { where: { alumnoId: string } }) =>
        store.consentimientos
          .filter((c) => c.alumnoId === where.alumnoId)
          .map((c) => ({
            ...c,
            tutor: {
              relaciones: [{ alumnoId: ALUMNO, puedeConsentir: true }],
            },
          })),
      ),
      update: jest.fn().mockImplementation(
        async ({ where, data }: { where: { id: string }; data: Partial<ConsentRow> }) => {
          const idx = store.consentimientos.findIndex((c) => c.id === where.id);
          store.consentimientos[idx] = { ...store.consentimientos[idx], ...data };
          return store.consentimientos[idx];
        },
      ),
    },
    alumno: {
      findUnique: jest.fn().mockResolvedValue({ id: ALUMNO, personaId: PERSONA }),
      findFirst: jest.fn().mockResolvedValue({ id: ALUMNO, personaId: PERSONA }),
    },
    persona: {
      update: jest.fn().mockResolvedValue({ id: PERSONA }),
    },
  };
}

function personInfoAna() {
  return { firstName: 'Ana', lastName: 'Pérez' };
}

describe('flujo consentimiento → enrolamiento facial', () => {
  let store: { consentimientos: ConsentRow[] };
  let prisma: ReturnType<typeof armarPrisma>;
  let hct: { api: { altaRapidaPersona: jest.Mock } };
  let consentimiento: ConsentimientoService;
  let enrolamiento: EnrolamientoService;

  beforeEach(() => {
    store = { consentimientos: [] };
    prisma = armarPrisma(store);
    hct = {
      api: {
        altaRapidaPersona: jest.fn().mockResolvedValue({ personId: 'hct-p-1' }),
      },
    };
    consentimiento = new ConsentimientoService(prisma as never);
    enrolamiento = new EnrolamientoService(
      consentimiento,
      hct as never,
      prisma as never,
    );
  });

  it('sin consentimiento, enrolarRostro lanza ForbiddenException y no llama HCT', async () => {
    await expect(
      enrolamiento.enrolarRostro({
        tenantId: TENANT,
        alumnoId: ALUMNO,
        personInfo: personInfoAna(),
        photoUrl: 'https://ejemplo/foto.jpg',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(hct.api.altaRapidaPersona).not.toHaveBeenCalled();
  });

  it('tutor otorga FACIAL_BIOMETRICO y enrolarRostro llama altaRapidaPersona', async () => {
    const otorgado = await consentimiento.otorgar({
      tenantId: TENANT,
      alumnoId: ALUMNO,
      tutorId: TUTOR,
      proposito: 'FACIAL_BIOMETRICO',
      medio: 'PORTAL_TUTOR',
    });

    expect(otorgado).toEqual(
      expect.objectContaining({
        proposito: 'FACIAL_BIOMETRICO',
        estado: 'OTORGADO',
        avisoHash: AVISO.hash,
      }),
    );
    expect(prisma.persona.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: PERSONA },
        data: expect.objectContaining({ consintioBiometricos: true }),
      }),
    );

    const out = await enrolamiento.enrolarRostro({
      tenantId: TENANT,
      alumnoId: ALUMNO,
      personInfo: personInfoAna(),
      photoData: 'BASE64_FOTO_NO_PERSISTIR',
      photoUrl: 'https://ejemplo/foto.jpg',
    });

    expect(out).toEqual({ personId: 'hct-p-1' });
    expect(hct.api.altaRapidaPersona).toHaveBeenCalledWith({
      personInfo: personInfoAna(),
      photoData: 'BASE64_FOTO_NO_PERSISTIR',
      photoUrl: 'https://ejemplo/foto.jpg',
      accessLevelList: undefined,
    });
    expect(prisma.persona.update).toHaveBeenCalledWith({
      where: { id: PERSONA },
      data: { hctPersonId: 'hct-p-1' },
    });
    // photoData solo viaja a HCT; Prisma no guarda plantilla ni foto
    expect(JSON.stringify(prisma.persona.update.mock.calls)).not.toContain(
      'BASE64_FOTO_NO_PERSISTIR',
    );
  });

  it('tras revocar FACIAL_BIOMETRICO, enrolarRostro vuelve a fallar', async () => {
    const otorgado = await consentimiento.otorgar({
      tenantId: TENANT,
      alumnoId: ALUMNO,
      tutorId: TUTOR,
      proposito: 'FACIAL_BIOMETRICO',
      medio: 'FIRMA_ELECTRONICA',
    });

    await consentimiento.revocar(otorgado.id);

    expect(prisma.persona.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: PERSONA },
        data: { consintioBiometricos: false },
      }),
    );

    await expect(
      enrolamiento.enrolarRostro({
        tenantId: TENANT,
        alumnoId: ALUMNO,
        personInfo: personInfoAna(),
        photoUrl: 'https://ejemplo/foto.jpg',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(hct.api.altaRapidaPersona).not.toHaveBeenCalled();
  });
});
