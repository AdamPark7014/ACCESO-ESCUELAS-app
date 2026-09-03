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
const CICLO = 'ciclo-2026';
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
      findMany: jest.fn().mockResolvedValue([]),
    },
    persona: {
      update: jest.fn().mockResolvedValue({ id: PERSONA }),
    },
    cicloEscolar: {
      findFirst: jest.fn().mockResolvedValue({ id: CICLO, nombre: '2026-2027' }),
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
    // Se guarda el id remoto y el ciclo en que se enroló (ADR-0006), nada más.
    expect(prisma.persona.update).toHaveBeenCalledWith({
      where: { id: PERSONA },
      data: {
        hctPersonId: 'hct-p-1',
        rostroCicloId: CICLO,
        rostroEnroladoEn: expect.any(Date),
      },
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

describe('re-enrolamiento por ciclo', () => {
  const store = { consentimientos: [] as never[] };

  function armar(cicloVigente: { id: string; nombre: string } | null, alumnos: unknown[]) {
    const prisma = armarPrisma(store as never);
    prisma.cicloEscolar.findFirst = jest.fn().mockResolvedValue(cicloVigente);
    prisma.alumno.findMany = jest.fn().mockResolvedValue(alumnos);
    const hct = { api: { altaRapidaPersona: jest.fn() } };
    return {
      prisma,
      servicio: new EnrolamientoService(
        new ConsentimientoService(prisma as never),
        hct as never,
        prisma as never,
      ),
    };
  }

  it('sella el enrolamiento con el ciclo vigente, no con una fecha suelta', async () => {
    const prisma = armarPrisma(store as never);
    const hct = { api: { altaRapidaPersona: jest.fn().mockResolvedValue({ personId: 'hct-9' }) } };
    prisma.consentimiento.findMany = jest.fn().mockResolvedValue([
      {
        proposito: 'FACIAL_BIOMETRICO',
        estado: 'OTORGADO',
        medio: 'FIRMA_ELECTRONICA',
        avisoHash: AVISO.hash,
        revocadoEn: null,
        tutor: { relaciones: [{ alumnoId: ALUMNO, puedeConsentir: true }] },
      },
    ]);
    const servicio = new EnrolamientoService(
      new ConsentimientoService(prisma as never),
      hct as never,
      prisma as never,
    );

    await servicio.enrolarRostro({
      tenantId: TENANT,
      alumnoId: ALUMNO,
      personInfo: personInfoAna(),
      photoUrl: 'https://ejemplo/foto.jpg',
    });

    const llamada = prisma.persona.update.mock.calls.at(-1)?.[0] as {
      data: { hctPersonId: string; rostroCicloId: string | null; rostroEnroladoEn: Date };
    };
    expect(llamada.data.hctPersonId).toBe('hct-9');
    expect(llamada.data.rostroCicloId).toBe(CICLO);
    expect(llamada.data.rostroEnroladoEn).toBeInstanceOf(Date);
    // La foto nunca se guarda: solo el id remoto y la marca de ciclo.
    expect(Object.keys(llamada.data).sort()).toEqual([
      'hctPersonId',
      'rostroCicloId',
      'rostroEnroladoEn',
    ]);
  });

  it('lista a quien tiene el rostro de un ciclo anterior', async () => {
    const { servicio } = armar({ id: CICLO, nombre: '2026-2027' }, [
      {
        id: 'a-1',
        nivel: 'PRIMARIA',
        credencialAlterna: false,
        persona: { nombre: 'Ana Pérez', rostroEnroladoEn: new Date('2025-08-01') },
      },
    ]);

    const r = await servicio.pendientesDeReenrolamiento(TENANT);
    expect(r.total).toBe(1);
    expect(r.alumnos[0]).toEqual(
      expect.objectContaining({ id: 'a-1', nombre: 'Ana Pérez', credencialAlterna: false }),
    );
  });

  it('busca los que no tienen el ciclo vigente, no los que sí', async () => {
    const { prisma, servicio } = armar({ id: CICLO, nombre: '2026-2027' }, []);
    await servicio.pendientesDeReenrolamiento(TENANT);

    const where = prisma.alumno.findMany.mock.calls[0][0].where;
    expect(where.tenantId).toBe(TENANT);
    expect(where.activo).toBe(true);
    expect(where.persona.consintioBiometricos).toBe(true);
    expect(where.persona.OR).toEqual([
      { rostroCicloId: null },
      { rostroCicloId: { not: CICLO } },
    ]);
  });

  it('sin ciclo vigente no inventa una lista de pendientes', async () => {
    const { prisma, servicio } = armar(null, []);
    const r = await servicio.pendientesDeReenrolamiento(TENANT);
    expect(r).toEqual({ ciclo: null, total: 0, alumnos: [] });
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
  });
});
