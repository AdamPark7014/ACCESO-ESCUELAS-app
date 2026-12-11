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

/** Persona sin rostro tomado todavía: es el estado del que se va a enrolar. */
const SIN_ROSTRO = { hctPersonId: null as string | null, rostroCicloId: null as string | null };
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
      // `persona` va incluida porque el servicio la selecciona para decidir la
      // idempotencia por ciclo (ADR-0006). Sin ella el simulacro miente: en la
      // base la relación es obligatoria y nunca falta, así que un mock sin
      // `persona` prueba un caso que no existe — y de hecho reventaba.
      // Alumno virgen: nunca se le tomó el rostro.
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: ALUMNO, personaId: PERSONA, persona: SIN_ROSTRO }),
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: ALUMNO, personaId: PERSONA, persona: SIN_ROSTRO }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    persona: {
      update: jest.fn().mockResolvedValue({ id: PERSONA }),
    },
    cicloEscolar: {
      findFirst: jest.fn().mockResolvedValue({ id: CICLO, nombre: '2026-2027' }),
      findMany: jest.fn().mockResolvedValue([{ id: CICLO, nombre: '2026-2027', calendario: 'ESCOLAR_SEP' }]),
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
        activo: true,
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
    prisma.cicloEscolar.findMany = jest
      .fn()
      .mockResolvedValue(cicloVigente ? [{ ...cicloVigente, calendario: 'ESCOLAR_SEP' }] : []);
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
      'activo',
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
    // Cada alumno contra el ciclo vigente de su calendario: aquí solo hay el escolar.
    expect(where.AND[0].OR).toEqual([
      {
        nivel: { not: 'UNIVERSIDAD' },
        persona: { OR: [{ rostroCicloId: null }, { rostroCicloId: { not: CICLO } }] },
      },
    ]);
  });

  it('sin ciclo vigente no inventa una lista de pendientes', async () => {
    const { prisma, servicio } = armar(null, []);
    const r = await servicio.pendientesDeReenrolamiento(TENANT);
    expect(r).toEqual({ ciclo: null, total: 0, alumnos: [] });
    expect(prisma.alumno.findMany).not.toHaveBeenCalled();
  });
});

/**
 * El candado que impide duplicar a un menor en la nube de Hikvision.
 *
 * `person/v1/persons/quick/add` no es idempotente: dos POST son dos personas
 * distintas en HCT, con dos plantillas del mismo niño y sin forma de saber
 * cuál usa el torniquete. El servicio lo evita comparando el ciclo sellado
 * contra el vigente — un chequeo que existía sin una sola prueba, porque el
 * simulacro del alumno venía sin `persona` y nunca llegaba hasta aquí.
 */
describe('no se enrola dos veces en el mismo ciclo', () => {
  const store = { consentimientos: [] as never[] };

  function conRostro(persona: { hctPersonId: string | null; rostroCicloId: string | null }) {
    const prisma = armarPrisma(store as never);
    prisma.cicloEscolar.findFirst = jest.fn().mockResolvedValue({ id: CICLO, nombre: '2026-2027' });
    prisma.alumno.findFirst = jest
      .fn()
      .mockResolvedValue({ id: ALUMNO, personaId: PERSONA, persona });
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
    const hct = { api: { altaRapidaPersona: jest.fn().mockResolvedValue({ personId: 'hct-otro' }) } };
    return {
      prisma,
      hct,
      servicio: new EnrolamientoService(
        new ConsentimientoService(prisma as never),
        hct as never,
        prisma as never,
      ),
    };
  }

  const peticion = {
    tenantId: TENANT,
    alumnoId: ALUMNO,
    personInfo: personInfoAna(),
    photoUrl: 'https://ejemplo/foto.jpg',
  };

  it('ya enrolado en el ciclo vigente: devuelve el id que hay y NO llama a Hikvision', async () => {
    const { servicio, hct, prisma } = conRostro({ hctPersonId: 'hct-1', rostroCicloId: CICLO });

    const out = await servicio.enrolarRostro(peticion);

    expect(out).toEqual({ personId: 'hct-1', yaEnrolado: true });
    expect(hct.api.altaRapidaPersona).not.toHaveBeenCalled();
    // Y no vuelve a sellar la persona: no hay nada que cambiar.
    expect(prisma.persona.update).not.toHaveBeenCalled();
  });

  it('enrolado en un ciclo ANTERIOR: se vuelve a tomar el rostro (ADR-0006)', async () => {
    // La cara de un niño cambia y el lector deja de reconocerla a media
    // marcha del ciclo. El rostro caduca a propósito.
    const { servicio, hct } = conRostro({ hctPersonId: 'hct-1', rostroCicloId: 'ciclo-viejo' });

    const out = await servicio.enrolarRostro(peticion);

    expect(hct.api.altaRapidaPersona).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ personId: 'hct-otro' });
  });

  it('con id pero sin ciclo sellado, se re-enrola: no se supone lo que no consta', async () => {
    // Son las personas anteriores a que existiera `rostroCicloId`. Darlas por
    // buenas sería afirmar un ciclo que nadie escribió.
    const { servicio, hct } = conRostro({ hctPersonId: 'hct-1', rostroCicloId: null });

    await servicio.enrolarRostro(peticion);

    expect(hct.api.altaRapidaPersona).toHaveBeenCalledTimes(1);
  });
});
