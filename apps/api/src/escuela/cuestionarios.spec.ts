import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { CuestionariosService } from './cuestionarios.service';

/** `count` de intentos que distingue los devueltos (estado DEVUELTO): ninguno en estas pruebas. */
const contarIntentos = (n: number) =>
  jest.fn((a?: { where?: { estado?: string } }) => Promise.resolve(a?.where?.estado ? 0 : n));

/** CUESTIONARIOS — se contestan en línea y se califican solos. */

const alumno = { id: 'u-al', rol: 'ALUMNO', email: 'a@x.mx', tenantId: 't1', alumnoId: 'al-1' } as UsuarioActual;
const tutor = { id: 'u-tut', rol: 'TUTOR', email: 't@x.mx', tenantId: 't1' } as UsuarioActual;
const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'd@x.mx', tenantId: 't1' } as UsuarioActual;
const AHORA = new Date('2026-12-02T16:00:00Z');

const preguntas = [
  { id: 'p1', tipo: 'VERDADERO_FALSO', enunciado: '¿2+2=4?', puntos: 1, opciones: null, correcta: true, orden: 0 },
  { id: 'p2', tipo: 'NUMERICA', enunciado: '3×3', puntos: 1, opciones: null, correcta: { valor: 9, tolerancia: 0 }, orden: 1 },
];
const tareaBase = {
  id: 'ta-1',
  venceEn: new Date('2026-12-03T05:59:00Z'),
  cierraEn: null,
  aceptaTarde: false,
  abreEn: null,
  intentosMax: 1,
  cuentaIntento: 'ULTIMO',
  curso: { id: 'c-1', grupoId: 'g-1' },
};

function armar(over: { intento?: Record<string, unknown>; mostrar?: string; enviados?: number } = {}) {
  const tx = {
    intentoCuestionario: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
    },
    intentoEntrega: {
      count: contarIntentos(0),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'ie-1', ...data })),
    },
    entrega: { upsert: jest.fn() },
  };
  const intentoCompleto =
    over.intento === undefined
      ? null
      : {
          id: 'iq-1',
          tareaId: 'ta-1',
          alumnoId: 'al-1',
          enviadoEn: null,
          limiteEn: new Date('2026-12-02T16:20:00Z'),
          respuestas: null,
          tarea: { ...tareaBase, cuestionario: { mostrarRespuestas: over.mostrar ?? 'AL_CERRAR', preguntas } },
          ...over.intento,
        };
  const prisma = {
    cuestionario: {
      findUnique: jest.fn().mockResolvedValue({ id: 'q-1', minutos: 20, mezclar: true, mostrarRespuestas: over.mostrar ?? 'AL_CERRAR', preguntas }),
      upsert: jest.fn(),
    },
    intentoCuestionario: {
      findFirst: jest.fn().mockResolvedValue(
        over.intento === undefined
          ? null
          : {
              id: 'iq-1',
              tareaId: 'ta-1',
              alumnoId: 'al-1',
              enviadoEn: null,
              limiteEn: new Date('2026-12-02T16:20:00Z'),
              respuestas: null,
              tarea: { ...tareaBase, cuestionario: { mostrarRespuestas: over.mostrar ?? 'AL_CERRAR', preguntas } },
              ...over.intento,
            },
      ),
      findUnique: jest.fn().mockResolvedValue(intentoCompleto),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'iq-n', ...data })),
      count: jest.fn().mockResolvedValue(over.enviados ?? 0),
    },
    intentoEntrega: { count: contarIntentos(0) },
    excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    preguntaCuestionario: { create: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const entregas = {
    tareaDelPlantel: jest.fn().mockResolvedValue(tareaBase),
    alumnoQueEntrega: jest.fn().mockResolvedValue('al-1'),
    recalcularResumen: jest.fn(),
  };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(true) };
  const svc = new CuestionariosService(prisma as never, docentes as never, entregas as never);
  return { prisma, tx, entregas, docentes, svc };
}

describe('CuestionariosService', () => {
  it('la familia no contesta el cuestionario por el alumno', async () => {
    const { svc } = armar();
    await expect(svc.iniciar('t1', tutor, 'ta-1', AHORA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('al abrir corre el reloj y manda las preguntas sin respuestas', async () => {
    const { prisma, svc } = armar();
    const r = await svc.iniciar('t1', alumno, 'ta-1', AHORA);
    expect(prisma.intentoCuestionario.create.mock.calls[0][0].data.limiteEn).toEqual(new Date('2026-12-02T16:20:00Z'));
    expect(JSON.stringify(r.preguntas)).not.toContain('"correcta"');
    expect(r.preguntas).toHaveLength(2);
  });

  it('el límite nunca pasa del vencimiento si no se acepta tarde', async () => {
    const { prisma, entregas, svc } = armar();
    entregas.tareaDelPlantel.mockResolvedValue({ ...tareaBase, venceEn: new Date('2026-12-02T16:05:00Z') });
    await svc.iniciar('t1', alumno, 'ta-1', AHORA);
    expect(prisma.intentoCuestionario.create.mock.calls[0][0].data.limiteEn).toEqual(new Date('2026-12-02T16:05:00Z'));
  });

  it('sin intentos restantes no abre otro', async () => {
    const { prisma, svc } = armar();
    prisma.intentoEntrega.count.mockImplementation(contarIntentos(1));
    await expect(svc.iniciar('t1', alumno, 'ta-1', AHORA)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enviar califica al momento, crea la entrega calificada y oculta lo correcto hasta el cierre', async () => {
    const { tx, entregas, svc } = armar({ intento: {} });
    const r = await svc.enviar('t1', alumno, 'iq-1', { p1: true, p2: 8 }, AHORA);
    expect(r).toMatchObject({ calificacion: 50, puntos: 1, posibles: 2 });
    expect(r.detalle).toBeUndefined();
    expect(tx.intentoEntrega.create.mock.calls[0][0].data).toMatchObject({ estado: 'CALIFICADO', calificacion: 50, numero: 1 });
    expect(entregas.recalcularResumen).toHaveBeenCalled();
  });

  it('A-01: al calificarse solo, avisa a la familia de la nota nueva (sin llevar la nota)', async () => {
    const intento = {
      tarea: {
        ...tareaBase,
        curso: { id: 'c-1', grupoId: 'g-1', tenantId: 't1' },
        cuestionario: { mostrarRespuestas: 'AL_CERRAR', preguntas },
      },
    };
    const { prisma, entregas, docentes } = armar({ intento });
    const avisos = { calificacionesPublicadas: jest.fn().mockResolvedValue({ encolados: 2, duplicados: 0 }) };
    const svc = new CuestionariosService(prisma as never, docentes as never, entregas as never, avisos as never);

    await svc.enviar('t1', alumno, 'iq-1', { p1: true, p2: 8 }, AHORA);

    expect(avisos.calificacionesPublicadas).toHaveBeenCalledTimes(1);
    expect(avisos.calificacionesPublicadas).toHaveBeenCalledWith('t1', 'ta-1', ['al-1']);
  });

  it('A-01: sin servicio de avisos (pruebas viejas) el alumno recibe su nota igual', async () => {
    const intento = {
      tarea: {
        ...tareaBase,
        curso: { id: 'c-1', grupoId: 'g-1', tenantId: 't1' },
        cuestionario: { mostrarRespuestas: 'AL_CERRAR', preguntas },
      },
    };
    const { prisma, entregas, docentes } = armar({ intento });
    const svc = new CuestionariosService(prisma as never, docentes as never, entregas as never);

    await expect(svc.enviar('t1', alumno, 'iq-1', { p1: true, p2: 8 }, AHORA)).resolves.toMatchObject({ calificacion: 50 });
  });

  it('con «al enviar» sí devuelve qué estuvo bien', async () => {
    const { svc } = armar({ intento: {}, mostrar: 'AL_ENVIAR' });
    const r = await svc.enviar('t1', alumno, 'iq-1', { p1: true, p2: 9 }, AHORA);
    expect(r.detalle).toHaveLength(2);
  });

  it('después del tiempo (más la gracia) ya no se acepta', async () => {
    const { svc } = armar({ intento: {} });
    await expect(svc.enviar('t1', alumno, 'iq-1', {}, new Date('2026-12-02T16:21:00Z'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('dos envíos del mismo intento: solo cuenta uno', async () => {
    const { tx, svc } = armar({ intento: {} });
    tx.intentoCuestionario.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.enviar('t1', alumno, 'iq-1', {}, AHORA)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.intentoEntrega.create).not.toHaveBeenCalled();
  });

  it('respuestas a preguntas que no son del cuestionario se ignoran', async () => {
    const { tx, svc } = armar({ intento: {} });
    await svc.enviar('t1', alumno, 'iq-1', { p1: true, inventada: 'x' } as never, AHORA);
    expect(tx.intentoCuestionario.updateMany.mock.calls[0][0].data.respuestas).toEqual({ p1: true });
  });

  it('no se cambian las preguntas cuando ya hay alumnos que contestaron', async () => {
    const { svc } = armar({ enviados: 3 });
    await expect(
      svc.agregarPregunta('t1', docente, 'ta-1', { tipo: 'VERDADERO_FALSO', enunciado: 'x', puntos: 1, correcta: true }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('un intento abierto que se quedó sin tiempo se cierra solo y no regala reloj', async () => {
    const { prisma, tx, svc } = armar({ intento: { limiteEn: new Date('2026-12-02T15:00:00Z') } });
    prisma.intentoEntrega.count.mockImplementation(contarIntentos(1)); // ya se contó el cerrado
    await expect(svc.iniciar('t1', alumno, 'ta-1', AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.intentoCuestionario.updateMany.mock.calls[0][0].where).toEqual({ id: 'iq-1', enviadoEn: null });
    expect(tx.intentoEntrega.create.mock.calls[0][0].data).toMatchObject({ calificacion: 0, numero: 1 });
    expect(prisma.intentoCuestionario.create).not.toHaveBeenCalled();
  });

  it('dos pestañas abriendo a la vez: la segunda retoma el intento abierto', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    prisma.intentoCuestionario.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'iq-otro', limiteEn: null });
    const r = await svc.iniciar('t1', alumno, 'ta-1', AHORA);
    expect(r.intentoId).toBe('iq-otro');
  });

  it('al enviar se vuelven a contar los intentos (no se pasa del máximo)', async () => {
    const { tx, svc } = armar({ intento: {} });
    tx.intentoEntrega.count.mockImplementation(contarIntentos(1));
    await expect(svc.enviar('t1', alumno, 'iq-1', {}, AHORA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.intentoEntrega.create).not.toHaveBeenCalled();
  });

  it('un número de intento repetido es conflicto, no error 500', async () => {
    const { tx, svc } = armar({ intento: {} });
    tx.intentoEntrega.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    await expect(svc.enviar('t1', alumno, 'iq-1', {}, AHORA)).rejects.toBeInstanceOf(ConflictException);
  });

  it('el límite sigue a la prórroga con su cierre corrido', async () => {
    const { prisma, entregas, svc } = armar();
    entregas.tareaDelPlantel.mockResolvedValue({
      ...tareaBase,
      aceptaTarde: true,
      venceEn: new Date('2026-12-02T16:05:00Z'),
      cierraEn: new Date('2026-12-02T16:10:00Z'),
    });
    prisma.cuestionario.findUnique.mockResolvedValue({ id: 'q-1', minutos: null, mezclar: false, mostrarRespuestas: 'NUNCA', preguntas });
    prisma.excepcionTarea.findUnique.mockResolvedValue({ venceEn: new Date('2026-12-02T16:30:00Z'), intentosExtra: 0 });
    await svc.iniciar('t1', alumno, 'ta-1', AHORA);
    // Vence 16:05 → 16:30 (25 min de prórroga): el cierre 16:10 se corre a 16:35.
    expect(prisma.intentoCuestionario.create.mock.calls[0][0].data.limiteEn).toEqual(new Date('2026-12-02T16:35:00Z'));
  });

  it('al cerrar no enseña respuestas mientras alguien tenga prórroga', async () => {
    const { prisma, svc } = armar({ intento: { enviadoEn: AHORA, respuestas: { p1: true } } });
    const despues = new Date('2026-12-03T07:00:00Z'); // ya venció la tarea
    prisma.excepcionTarea.findMany.mockResolvedValue([{ venceEn: new Date('2026-12-05T05:59:00Z') }]);
    (prisma.intentoCuestionario.findFirst as jest.Mock).mockResolvedValue({
      id: 'iq-1',
      alumnoId: 'al-1',
      enviadoEn: AHORA,
      respuestas: { p1: true },
      tarea: { ...tareaBase, cuestionario: { mostrarRespuestas: 'AL_CERRAR', preguntas } },
    });
    const r = await svc.resultado('t1', alumno, 'iq-1', despues);
    expect(JSON.stringify(r.preguntas)).not.toContain('"correcta"');
    prisma.excepcionTarea.findMany.mockResolvedValue([]);
    const r2 = await svc.resultado('t1', alumno, 'iq-1', despues);
    expect(r2.preguntas[0]).toHaveProperty('correcta', true);
  });

  it('respuestas con forma rara se descartan sin tronar', async () => {
    const { tx, svc } = armar({ intento: {} });
    await svc.enviar('t1', alumno, 'iq-1', { p1: { $ne: 1 }, p2: '9' } as never, AHORA);
    expect(tx.intentoCuestionario.updateMany.mock.calls[0][0].data.respuestas).toEqual({ p2: '9' });
  });

  it('con un alumno ya dentro no se cambia el tiempo', async () => {
    const { prisma, svc } = armar({ enviados: 1 });
    await expect(svc.configurar('t1', docente, 'ta-1', { minutos: 5 })).rejects.toBeInstanceOf(ConflictException);
    await svc.configurar('t1', docente, 'ta-1', { minutos: 20, mostrarRespuestas: 'NUNCA' });
    expect(prisma.cuestionario.upsert).toHaveBeenCalled();
  });
});
