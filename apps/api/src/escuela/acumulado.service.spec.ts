import { ForbiddenException } from '@nestjs/common';
import { AcumuladoService } from './acumulado.service';

// T1-DOCENTE

/**
 * El acumulado del portal del papá, visto desde la única pregunta que este
 * turno le hace: **¿cuenta igual un paso que vio la máquina que uno que
 * tecleó el maestro?**
 *
 * La respuesta tiene dos mitades y las dos importan:
 *
 *   · ¿VINO? — sí, cuentan igual. Si el lector murió y el maestro pasó lista a
 *     mano, el niño vino. Contarlo como falta sería castigarlo por una avería
 *     del colegio, y esa falta acaba en la conversación con su familia.
 *   · ¿A QUÉ HORA? — no. La hora de un marcaje manual es una convención. Un
 *     retardo derivado de ella es una suposición con formato de dato.
 *
 * Las horas van en UTC porque así las guarda Postgres; el colegio está en
 * UTC-6. 2026-09-03T13:40Z son las 07:40 del jueves 3 en el plantel.
 */
const JUEVES_0740 = new Date('2026-09-03T13:40:00.000Z');
const JUEVES_0830 = new Date('2026-09-03T14:30:00.000Z');
const VIERNES_MEDIODIA = new Date('2026-09-04T18:00:00.000Z');

type Marcaje = {
  alumnoId: string;
  ocurrioEn: Date;
  clasificacion: string | null;
  origen: string;
};

/**
 * El periodo se fija a un tramo cerrado y pasado (3 y 4 de septiembre) para
 * que la cuenta no dependa del día en que se corran las pruebas.
 */
function prismaMock(marcajes: Marcaje[], over: Record<string, any> = {}) {
  return {
    alumno: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'al1',
          nivel: 'PRIMARIA',
          grupoId: 'g1',
          persona: { nombre: 'Ana' },
          grupo: { nombre: '3o A' },
        },
      ]),
    },
    diaNoLaborable: { findMany: jest.fn().mockResolvedValue([]) },
    asistenciaMarcaje: { findMany: jest.fn().mockResolvedValue(marcajes) },
    justificante: { findMany: jest.fn().mockResolvedValue([]) },
    periodoEvaluacion: {
      findFirst: jest.fn().mockResolvedValue({
        nombre: 'Trimestre 1',
        inicia: new Date('2026-09-03T06:00:00.000Z'),
        termina: new Date('2027-01-01T06:00:00.000Z'),
      }),
    },
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue(null) },
    ...over,
  } as any;
}

const svc = (prisma: any) => new AcumuladoService(prisma);

describe('AcumuladoService — asistencia: cuentan todos los orígenes', () => {
  it('un marcaje MANUAL evita la falta: el niño vino', async () => {
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0740, clasificacion: null, origen: 'MANUAL' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];

    expect(ana.presentes).toBeGreaterThanOrEqual(1);
    expect(ana.diasSoloConMarcajeManual).toBe(1);
  });

  it('el filtro de la consulta NO recorta por origen: si lo hiciera, saldría falta', async () => {
    const prisma = prismaMock([]);
    await svc(prisma).deTodoElPlantel('t1');

    const where = prisma.asistenciaMarcaje.findMany.mock.calls[0][0].where;
    expect(where).not.toHaveProperty('origen');
    // Sí sigue recortando por sentido: una salida sin entrada no prueba que vino.
    expect(where.sentido).toBe('ENTRADA');
  });
});

describe('AcumuladoService — justificantes: solo vale el APROBADO (decisión e)', () => {
  it('la consulta de justificantes recorta por estado APROBADO', async () => {
    const prisma = prismaMock([]);
    await svc(prisma).deTodoElPlantel('t1');

    expect(prisma.justificante.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.justificante.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
      estado: 'APROBADO',
    });
  });
});

describe('AcumuladoService — puntualidad: solo TORNIQUETE', () => {
  it('un RETARDO del torniquete sí se cuenta', async () => {
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0830, clasificacion: 'RETARDO', origen: 'TORNIQUETE' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];

    expect(ana.retardos).toBe(1);
    expect(ana.diasSoloConMarcajeManual).toBe(0);
  });

  it('un RETARDO colgado de un marcaje MANUAL no se cuenta', async () => {
    // Es la fila que dejaría una reclasificación vieja, o un importador
    // descuidado. El acumulado no puede fiarse de que nadie la escriba nunca:
    // si la ve, la ignora.
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0830, clasificacion: 'RETARDO', origen: 'MANUAL' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];

    expect(ana.retardos).toBe(0);
    // Pero sigue contando como que vino.
    expect(ana.presentes).toBeGreaterThanOrEqual(1);
  });

  it('tampoco uno IMPORTADO de otro sistema', async () => {
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0830, clasificacion: 'RETARDO', origen: 'IMPORTADO' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];
    expect(ana.retardos).toBe(0);
  });
});

describe('AcumuladoService — «solo manual» es de verdad solo', () => {
  it('el día que además pasó por el lector no se advierte', async () => {
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0740, clasificacion: 'ENTRADA', origen: 'TORNIQUETE' },
      // Alguien lo marcó también a mano el mismo día: el día no tiene nada de
      // excepcional, así que no hay nada que advertir.
      { alumnoId: 'al1', ocurrioEn: JUEVES_0830, clasificacion: null, origen: 'MANUAL' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];

    expect(ana.diasSoloConMarcajeManual).toBe(0);
  });

  it('dos días distintos a mano se cuentan los dos', async () => {
    const prisma = prismaMock([
      { alumnoId: 'al1', ocurrioEn: JUEVES_0740, clasificacion: null, origen: 'MANUAL' },
      { alumnoId: 'al1', ocurrioEn: VIERNES_MEDIODIA, clasificacion: null, origen: 'MANUAL' },
    ]);

    const [ana] = [...(await svc(prisma).deTodoElPlantel('t1')).values()];

    expect(ana.diasSoloConMarcajeManual).toBe(2);
  });
});

describe('AcumuladoService — alcance', () => {
  it('un tutor sin expediente de familia no lee el acumulado de nadie', async () => {
    await expect(svc(prismaMock([])).delTutor('t1', null)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
