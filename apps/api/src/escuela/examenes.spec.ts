import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { BancosPreguntasService } from './bancos-preguntas.service';
import { CuestionariosService } from './cuestionarios.service';

/** EXÁMENES (fase 1): nivel de seguridad, sorteo del banco, incidentes y pausa. */

const alumno = { id: 'u-al', rol: 'ALUMNO', email: 'a@x.mx', tenantId: 't1', alumnoId: 'al-1' } as UsuarioActual;
const docente = { id: 'u-doc', rol: 'DOCENTE', email: 'd@x.mx', tenantId: 't1' } as UsuarioActual;
const otroDocente = { id: 'u-otro', rol: 'DOCENTE', email: 'o@x.mx', tenantId: 't1' } as UsuarioActual;
const AHORA = new Date('2026-12-08T16:00:00Z');

const tarea = {
  id: 'ta-1',
  venceEn: new Date('2026-12-09T05:59:00Z'),
  cierraEn: null,
  aceptaTarde: false,
  abreEn: null,
  intentosMax: 1,
  cuentaIntento: 'ULTIMO',
  curso: { id: 'c-1', grupoId: 'g-1' },
};
const banco = Array.from({ length: 6 }, (_, i) => ({
  id: `pb${i}`,
  bancoId: 'b1',
  tipo: 'VERDADERO_FALSO',
  enunciado: `P${i}`,
  puntos: 1,
  opciones: null,
  correcta: true,
  tema: null,
  dificultad: i < 3 ? 'FACIL' : 'DIFICIL',
}));

function armar(cuestionario: Record<string, unknown> = {}, intentoAbierto: Record<string, unknown> | null = null) {
  const c = {
    id: 'q-1',
    minutos: 30,
    mezclar: false,
    mostrarRespuestas: 'AL_CERRAR',
    nivel: 'VIGILADO',
    alSalir: 'PAUSAR',
    anularSiIA: true,
    unaPorPantalla: true,
    sinRegresar: false,
    calculadora: false,
    preguntas: [],
    sorteos: [{ bancoId: 'b1', cantidad: 2, dificultad: 'DIFICIL', tema: null }],
    ...cuestionario,
  };
  const prisma = {
    cuestionario: { findUnique: jest.fn().mockResolvedValue(c), upsert: jest.fn() },
    preguntaBanco: { findMany: jest.fn().mockResolvedValue(banco) },
    bancoPreguntas: { findMany: jest.fn().mockResolvedValue([{ id: 'b1' }]) },
    reglaSorteo: { deleteMany: jest.fn(), create: jest.fn() },
    intentoCuestionario: {
      findFirst: jest.fn().mockResolvedValue(intentoAbierto),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'iq-n', ...data })),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
    },
    intentoEntrega: { count: jest.fn().mockResolvedValue(0) },
    excepcionTarea: { findUnique: jest.fn().mockResolvedValue(null) },
    incidenteExamen: { create: jest.fn() },
    $transaction: jest.fn(async (x: unknown) => (Array.isArray(x) ? Promise.all(x) : x)),
  };
  const entregas = {
    tareaDelPlantel: jest.fn().mockResolvedValue(tarea),
    alumnoQueEntrega: jest.fn().mockResolvedValue('al-1'),
  };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(true) };
  const svc = new CuestionariosService(prisma as never, docentes as never, entregas as never);
  return { prisma, svc, c };
}

const intentoVigilado = (over: Record<string, unknown> = {}) => ({
  id: 'iq-1',
  iniciadoEn: new Date('2026-12-08T15:50:00Z'),
  enviadoEn: null,
  tarea: { cuestionario: { nivel: 'VIGILADO', alSalir: 'PAUSAR', anularSiIA: true, ...over } },
});

describe('sorteo del banco al abrir', () => {
  it('congela en el intento las preguntas que le tocaron, con su respuesta, y no se las manda', async () => {
    const { prisma, svc } = armar();
    const r = await svc.iniciar('t1', alumno, 'ta-1', AHORA);
    const congeladas = prisma.intentoCuestionario.create.mock.calls[0][0].data.preguntasSorteadas;
    expect(congeladas).toHaveLength(2);
    expect(congeladas.every((p: { id: string; dificultad: string }) => p.id.startsWith('b_') && p.dificultad === 'DIFICIL')).toBe(true);
    expect(r.preguntas.map((p) => p.id).sort()).toEqual(congeladas.map((p: { id: string }) => p.id).sort());
    expect(JSON.stringify(r.preguntas)).not.toContain('correcta');
    expect(r.examen).toMatchObject({ nivel: 'VIGILADO', unaPorPantalla: true });
  });

  it('si el banco ya no alcanza, no abre (mejor que un examen incompleto)', async () => {
    const { prisma, svc } = armar();
    prisma.preguntaBanco.findMany.mockResolvedValue(banco.slice(0, 4));
    await expect(svc.iniciar('t1', alumno, 'ta-1', AHORA)).rejects.toBeInstanceOf(ConflictException);
  });

  it('el maestro no puede pedir más de lo que tiene el banco', async () => {
    const { svc } = armar();
    await expect(
      svc.definirSorteo('t1', docente, 'ta-1', [{ bancoId: 'b1', cantidad: 4, dificultad: 'FACIL' }]),
    ).rejects.toThrow(/faltan 1/);
  });

  it('ni sortear de un banco ajeno que no está compartido', async () => {
    const { prisma, svc } = armar();
    prisma.bancoPreguntas.findMany.mockResolvedValue([]);
    await expect(
      svc.definirSorteo('t1', docente, 'ta-1', [{ bancoId: 'b1', cantidad: 1 }]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('nivel de seguridad', () => {
  it('Bloqueado no se ofrece todavía: llega con el modo examen de la app', async () => {
    const { svc } = armar();
    await expect(svc.configurar('t1', docente, 'ta-1', { nivel: 'BLOQUEADO' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('un examen Bloqueado no se abre en la web', async () => {
    const { svc } = armar({ nivel: 'BLOQUEADO' });
    await expect(svc.iniciar('t1', alumno, 'ta-1', AHORA)).rejects.toMatchObject({
      response: { error: 'SOLO_EN_LA_APP' },
    });
  });

  it('con alumnos dentro no se cambia el nivel', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.count.mockResolvedValue(3);
    await expect(
      svc.configurar('t1', docente, 'ta-1', { minutos: 30, mezclar: false, nivel: 'ABIERTO' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('«no regresar» se apaga solo si no es una pregunta por pantalla', async () => {
    const { prisma, svc } = armar({ unaPorPantalla: false });
    await svc.configurar('t1', docente, 'ta-1', { minutos: 30, mezclar: false, unaPorPantalla: false, sinRegresar: true });
    expect(prisma.cuestionario.upsert.mock.calls[0][0].update.sinRegresar).toBe(false);
  });
});

describe('incidentes durante el examen', () => {
  it('salir de pantalla completa en Vigilado con «Pausar» pausa el examen', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue(intentoVigilado());
    const r = await svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'SALIO_PANTALLA_COMPLETA', segundos: 12 }, AHORA);
    expect(r.accion).toBe('PAUSADO');
    expect(prisma.incidenteExamen.create.mock.calls[0][0].data).toMatchObject({ tipo: 'SALIO_PANTALLA_COMPLETA', segundos: 12 });
    expect(prisma.intentoCuestionario.updateMany.mock.calls[0][0].data).toEqual({ pausadoEn: AHORA });
  });

  it('abrir una app de IA anula el examen (decisión de Adam)', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue(intentoVigilado());
    const r = await svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'ABRIO_APP_PROHIBIDA', detalle: 'chatgpt' }, AHORA);
    expect(r.accion).toBe('ANULADO');
    expect(prisma.intentoCuestionario.updateMany.mock.calls[0][0].data).toMatchObject({ motivoAnulado: 'Abrió chatgpt' });
  });

  it('pegar texto solo se anota', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue(intentoVigilado());
    expect((await svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'PEGAR' }, AHORA)).accion).toBe('ANOTADO');
    expect(prisma.intentoCuestionario.updateMany).not.toHaveBeenCalled();
  });

  it('en Abierto todo se anota y nada se pausa', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue(intentoVigilado({ nivel: 'ABIERTO' }));
    expect((await svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'CAMBIO_PESTANA' }, AHORA)).accion).toBe('ANOTADO');
  });

  it('un tipo inventado se rechaza y una hora del futuro se cambia por la del servidor', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue(intentoVigilado({ alSalir: 'ANOTAR' }));
    await expect(svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'HACKEO' }, AHORA)).rejects.toBeInstanceOf(BadRequestException);
    await svc.reportarIncidente('t1', alumno, 'iq-1', { tipo: 'CAMBIO_PESTANA', ocurrioEn: '2030-01-01T00:00:00Z' }, AHORA);
    expect(prisma.incidenteExamen.create.mock.calls[0][0].data.ocurrioEn).toEqual(AHORA);
  });

  it('en pausa no puede seguir ni enviar hasta que el maestro lo deje', async () => {
    const pausado = { id: 'iq-1', enviadoEn: null, limiteEn: null, pausadoEn: AHORA, anuladoEn: null };
    const { svc } = armar({}, pausado);
    await expect(svc.iniciar('t1', alumno, 'ta-1', AHORA)).rejects.toMatchObject({ response: { error: 'PAUSADO' } });
    await expect(svc.enviar('t1', alumno, 'iq-1', {}, AHORA)).rejects.toMatchObject({ response: { error: 'PAUSADO' } });
  });

  it('el maestro lo deja continuar y queda anotado', async () => {
    const { prisma, svc } = armar();
    prisma.intentoCuestionario.findFirst.mockResolvedValue({ id: 'iq-1', enviadoEn: null, tarea: { id: 'ta-1', curso: { id: 'c-1' } } });
    await svc.dejarContinuar('t1', docente, 'iq-1', AHORA);
    expect(prisma.intentoCuestionario.update.mock.calls[0][0].data).toEqual({ pausadoEn: null, anuladoEn: null, motivoAnulado: null });
    expect(prisma.incidenteExamen.create.mock.calls[0][0].data.tipo).toBe('CODIGO_DOCENTE');
  });
});

describe('bancos de preguntas', () => {
  function bancos(b: Record<string, unknown> | null) {
    const prisma = {
      bancoPreguntas: { findFirst: jest.fn().mockResolvedValue(b), update: jest.fn(), delete: jest.fn() },
      preguntaBanco: { count: jest.fn().mockResolvedValue(0), create: jest.fn(), deleteMany: jest.fn() },
      reglaSorteo: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(async (x: unknown[]) => Promise.all(x)),
    };
    return { prisma, svc: new BancosPreguntasService(prisma as never) };
  }
  const delDocente = { id: 'b1', tenantId: 't1', autorUsuarioId: 'u-doc', compartido: true };

  it('otro maestro ve un banco compartido pero no lo cambia', async () => {
    const { svc } = bancos(delDocente);
    await expect(svc.agregarPregunta('t1', otroDocente, 'b1', { tipo: 'VERDADERO_FALSO', enunciado: 'x', puntos: 1, correcta: true })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('un banco ajeno sin compartir ni se ve', async () => {
    const { svc } = bancos({ ...delDocente, compartido: false });
    await expect(svc.ver('t1', otroDocente, 'b1')).rejects.toThrow(/no encontrado/);
  });

  it('valida la pregunta y su dificultad antes de guardarla', async () => {
    const { prisma, svc } = bancos(delDocente);
    await expect(svc.agregarPregunta('t1', docente, 'b1', { tipo: 'ORDENAR', enunciado: 'x', puntos: 1, opciones: [], correcta: [] })).rejects.toBeInstanceOf(BadRequestException);
    await svc.agregarPregunta('t1', docente, 'b1', { tipo: 'VERDADERO_FALSO', enunciado: 'El Sol es una estrella', puntos: 1, correcta: true, dificultad: 'FACIL', tema: 'Astronomía' });
    expect(prisma.preguntaBanco.create.mock.calls[0][0].data).toMatchObject({ dificultad: 'FACIL', tema: 'Astronomía' });
  });

  it('no se borra un banco que usa algún examen', async () => {
    const { prisma, svc } = bancos(delDocente);
    prisma.reglaSorteo.count.mockResolvedValue(1);
    await expect(svc.borrar('t1', docente, 'b1')).rejects.toBeInstanceOf(ConflictException);
  });
});
