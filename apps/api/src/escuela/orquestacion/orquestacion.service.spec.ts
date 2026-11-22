import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AsistenciaProyeccionService } from '../asistencia-proyeccion.service';
import { AlertasAccesoService } from './alertas-acceso.service';
import { diaSemanaIso, OrquestacionService } from './orquestacion.service';
import { ReglasAccesoService } from './reglas-acceso.service';

/** 14:30 UTC = 08:30 en el plantel (America/Mexico_City): 30 min tarde en primaria. */
const T_0830_LOCAL = new Date('2026-11-24T14:30:00.000Z');
/** 16:30 UTC = 10:30 en el plantel: media mañana. */
const T_1030_LOCAL = new Date('2026-11-24T16:30:00.000Z');

const fila = (r: Record<string, unknown>) => ({
  id: 'r1',
  tenantId: 't1',
  nombre: 'Regla',
  descripcion: null,
  activa: true,
  prioridad: 0,
  efecto: 'ALERTA_PASO',
  tiposPersona: [],
  niveles: [],
  grupoIds: [],
  personaIds: [],
  puertaIds: [],
  sentido: 'CUALQUIERA',
  diasSemana: [],
  horaDesde: null,
  horaHasta: null,
  vigenteDesde: null,
  vigenteHasta: null,
  calendario: 'SIEMPRE',
  toleranciaMin: null,
  severidad: 'ATENCION',
  mensaje: null,
  plantilla: null,
  creadoPorId: null,
  creadoEn: new Date(),
  actualizadoEn: new Date(),
  ...r,
});

function prismaBase(reglas: unknown[] = [], extra: Record<string, unknown> = {}) {
  return {
    reglaAcceso: {
      findMany: jest.fn().mockResolvedValue(reglas),
      findFirst: jest.fn(),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'nueva', ...data })),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'r1', ...data })),
      delete: jest.fn().mockResolvedValue({}),
    },
    alertaAcceso: {
      create: jest.fn().mockResolvedValue({}),
      groupBy: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    diaNoLaborable: { count: jest.fn().mockResolvedValue(0) },
    persona: { count: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn() },
    grupoEscolar: { count: jest.fn() },
    puerta: { count: jest.fn(), findUnique: jest.fn().mockResolvedValue(null) },
    ...extra,
  };
}

describe('OrquestacionService', () => {
  it('diaSemanaIso: lunes 1, domingo 7', () => {
    expect(diaSemanaIso('2026-11-23')).toBe(1);
    expect(diaSemanaIso('2026-11-29')).toBe(7);
  });

  it('cachea las reglas activas y las olvida al invalidar', async () => {
    const prisma = prismaBase([fila({})]);
    const svc = new OrquestacionService(prisma as never);
    await svc.reglasActivas('t1', 1000);
    await svc.reglasActivas('t1', 2000);
    expect(prisma.reglaAcceso.findMany).toHaveBeenCalledTimes(1);
    svc.invalidar('t1');
    await svc.reglasActivas('t1', 3000);
    expect(prisma.reglaAcceso.findMany).toHaveBeenCalledTimes(2);
  });

  it('falla abierta: si la base de reglas cae, el dictamen es el del motor', async () => {
    const prisma = prismaBase();
    prisma.reglaAcceso.findMany.mockRejectedValue(new Error('se cayó'));
    const svc = new OrquestacionService(prisma as never);
    const d = await svc.dictaminar({
      tenantId: 't1',
      personaId: 'p1',
      tipoPersona: 'ALUMNO',
      nivel: 'PRIMARIA',
      grupoId: null,
      puertaId: null,
      sentido: 'ENTRADA',
      ocurrioEn: T_0830_LOCAL,
      clasificacionBase: 'RETARDO',
      entradaHasta: '08:00',
    });
    expect(d).toMatchObject({ clasificacion: 'RETARDO', avisarTutor: true, alertas: [] });
  });

  it('mide los minutos tarde en la hora del plantel', async () => {
    const svc = new OrquestacionService(prismaBase() as never);
    const paso = await svc.construirPaso({
      tenantId: 't1',
      personaId: 'p1',
      tipoPersona: 'ALUMNO',
      nivel: 'PRIMARIA',
      grupoId: null,
      puertaId: null,
      sentido: 'ENTRADA',
      ocurrioEn: T_0830_LOCAL,
      clasificacionBase: 'RETARDO',
      entradaHasta: '08:00',
    });
    expect(paso).toMatchObject({ fecha: '2026-11-24', hora: '08:30', diaSemana: 2, minutosTarde: 30 });
  });

  it('sábado y domingo cuentan como días sin clases aunque no estén en el calendario', async () => {
    const svc = new OrquestacionService(prismaBase() as never);
    const base = {
      tenantId: 't1',
      personaId: 'p1',
      tipoPersona: 'ALUMNO' as const,
      nivel: 'PRIMARIA' as const,
      grupoId: null,
      puertaId: null,
      sentido: 'ENTRADA' as const,
      clasificacionBase: 'ENTRADA' as const,
      entradaHasta: '08:00',
    };
    // Sábado 28 nov 2026, 10:00 en el plantel.
    const sabado = await svc.construirPaso({ ...base, ocurrioEn: new Date('2026-11-28T16:00:00Z') });
    expect(sabado).toMatchObject({ diaSemana: 6, diaNoLaborable: true });
    const martes = await svc.construirPaso({ ...base, ocurrioEn: T_1030_LOCAL });
    expect(martes).toMatchObject({ diaSemana: 2, diaNoLaborable: false });
  });

  it('una alerta reentregada no se duplica ni rompe', async () => {
    const prisma = prismaBase();
    prisma.alertaAcceso.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
    );
    const svc = new OrquestacionService(prisma as never);
    const n = await svc.registrarAlertas(
      't1',
      {
        clasificacion: 'SALIDA',
        clasificacionAjustada: false,
        avisarTutor: true,
        reglasAplicadas: ['r1'],
        traza: [],
        alertas: [
          { reglaId: 'r1', reglaNombre: 'x', severidad: 'URGENTE', codigo: 'SALIDA_NO_AUTORIZADA', mensaje: 'm' },
        ],
      },
      { eventoAccesoId: 'ev1', personaId: 'p1', personaNombre: 'Ana', puertaNombre: null, ocurrioEn: T_1030_LOCAL },
    );
    expect(n).toBe(0);
  });
});

describe('Proyección con reglas del plantel', () => {
  type PrismaProyeccion = ReturnType<typeof prismaBase> & {
    asistenciaMarcaje: { create: jest.Mock; findUnique: jest.Mock; findFirst: jest.Mock };
  };
  function prismaProyeccion(
    reglas: unknown[],
    tipo = 'ALUMNO',
    sentidoPuerta: string | null = null,
  ): PrismaProyeccion {
    return prismaBase(reglas, {
      persona: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p1',
          tenantId: 't1',
          nombre: 'Ana',
          tipo,
          alumno:
            tipo === 'ALUMNO'
              ? {
                  id: 'al1',
                  activo: true,
                  nivel: 'PRIMARIA',
                  grupoId: 'g1',
                  credencialAlterna: false,
                  tutores: [{ puedeConsentir: true, tutor: { id: 'tu1', telefono: null } }],
                }
              : null,
        }),
      },
      asistenciaMarcaje: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'm1', ...data })),
      },
      puerta: {
        findUnique: jest
          .fn()
          .mockResolvedValue(sentidoPuerta ? { sentido: sentidoPuerta, nombre: 'Puerta norte' } : null),
      },
    }) as PrismaProyeccion;
  }

  const jornada = {
    paraNivel: jest.fn().mockResolvedValue({
      nivel: 'PRIMARIA',
      entradaDesde: '07:30',
      entradaHasta: '08:00',
      antiPassbackMin: 0,
      configurada: true,
      actualizadoEn: null,
    }),
  };

  function montar(prisma: ReturnType<typeof prismaProyeccion>) {
    const notificaciones = { avisarAcceso: jest.fn().mockResolvedValue(undefined) };
    const orq = new OrquestacionService(prisma as never);
    const svc = new AsistenciaProyeccionService(
      prisma as never,
      notificaciones as never,
      jornada as never,
      orq,
    );
    return { svc, notificaciones };
  }

  const evento = (extra: Record<string, unknown> = {}) => ({
    id: 'ev1',
    personaId: 'p1',
    puertaId: 'pu1',
    ocurrioEn: T_0830_LOCAL,
    exitoso: true,
    ...extra,
  });

  it('la tolerancia del plantel convierte el retardo en entrada al proyectar', async () => {
    const prisma = prismaProyeccion(
      [fila({ efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 45, sentido: 'ENTRADA' })],
      'ALUMNO',
      'ENTRADA',
    );
    const { svc } = montar(prisma);
    await svc.proyectarEventoCreado(evento());
    expect(prisma.asistenciaMarcaje.create.mock.calls[0][0].data.clasificacion).toBe('ENTRADA');
  });

  it('sin reglas, el mismo paso sigue siendo retardo', async () => {
    const prisma = prismaProyeccion([], 'ALUMNO', 'ENTRADA');
    const { svc } = montar(prisma);
    await svc.proyectarEventoCreado(evento());
    expect(prisma.asistenciaMarcaje.create.mock.calls[0][0].data.clasificacion).toBe('RETARDO');
  });

  it('una salida a media mañana levanta alerta, se registra y la familia recibe su aviso', async () => {
    const prisma = prismaProyeccion(
      [
        fila({
          nombre: 'Salida en horario de clase',
          efecto: 'ALERTA_SALIDA',
          sentido: 'SALIDA',
          horaDesde: '08:00',
          horaHasta: '13:00',
          severidad: 'URGENTE',
        }),
      ],
      'ALUMNO',
      'SALIDA',
    );
    const { svc, notificaciones } = montar(prisma);
    const ok = await svc.proyectarEventoCreado(evento({ ocurrioEn: T_1030_LOCAL }));
    expect(ok).toBe(true);
    expect(prisma.asistenciaMarcaje.create.mock.calls[0][0].data.clasificacion).toBe('SALIDA');
    expect(prisma.alertaAcceso.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 't1',
        eventoAccesoId: 'ev1',
        personaNombre: 'Ana',
        puertaNombre: 'Puerta norte',
        codigo: 'SALIDA_NO_AUTORIZADA',
        severidad: 'URGENTE',
      }),
    });
    expect(notificaciones.avisarAcceso).toHaveBeenCalled();
  });

  it('silenciar apaga el aviso a la familia pero el marcaje queda', async () => {
    const prisma = prismaProyeccion(
      [fila({ efecto: 'SILENCIAR_AVISO_TUTOR', sentido: 'SALIDA' })],
      'ALUMNO',
      'SALIDA',
    );
    const { svc, notificaciones } = montar(prisma);
    expect(await svc.proyectarEventoCreado(evento({ ocurrioEn: T_1030_LOCAL }))).toBe(true);
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalled();
    expect(notificaciones.avisarAcceso).not.toHaveBeenCalled();
  });

  it('el paso de un docente no hace marcaje, pero sí pasa por las reglas', async () => {
    const prisma = prismaProyeccion(
      [fila({ efecto: 'ALERTA_PASO', tiposPersona: ['DOCENTE', 'STAFF'] })],
      'DOCENTE',
      'ENTRADA',
    );
    const { svc, notificaciones } = montar(prisma);
    expect(await svc.proyectarEventoCreado(evento())).toBe(false);
    expect(prisma.asistenciaMarcaje.create).not.toHaveBeenCalled();
    expect(prisma.alertaAcceso.create).toHaveBeenCalledTimes(1);
    expect(notificaciones.avisarAcceso).not.toHaveBeenCalled();
  });

  it('un intento fallido de personal no levanta alerta', async () => {
    const prisma = prismaProyeccion([fila({ efecto: 'ALERTA_PASO' })], 'STAFF', 'ENTRADA');
    const { svc } = montar(prisma);
    await svc.proyectarEventoCreado(evento({ exitoso: false }));
    expect(prisma.alertaAcceso.create).not.toHaveBeenCalled();
  });
});

describe('ReglasAccesoService', () => {
  const jornada = {
    paraNivel: jest.fn().mockResolvedValue({ entradaHasta: '08:00', entradaDesde: '07:30' }),
  };
  const montar = (prisma = prismaBase()) => {
    const orq = new OrquestacionService(prisma as never);
    const invalidar = jest.spyOn(orq, 'invalidar');
    return { svc: new ReglasAccesoService(prisma as never, orq, jornada as never), prisma, invalidar };
  };

  it('crea una regla válida e invalida la caché', async () => {
    const { svc, prisma, invalidar } = montar();
    await svc.crear('t1', {
      nombre: '  Tolerancia lluvia ',
      efecto: 'TOLERANCIA_ENTRADA',
      toleranciaMin: 15,
      sentido: 'ENTRADA',
      diasSemana: [3, 1, 1],
    });
    expect(prisma.reglaAcceso.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't1',
      nombre: 'Tolerancia lluvia',
      toleranciaMin: 15,
      diasSemana: [1, 3],
    });
    expect(invalidar).toHaveBeenCalledWith('t1');
  });

  it('rechaza una regla incoherente con el primer error en el mensaje', async () => {
    const { svc } = montar();
    await expect(
      svc.crear('t1', { nombre: 'x', efecto: 'TOLERANCIA_ENTRADA' }),
    ).rejects.toThrow('La tolerancia va de 1 a 240 minutos.');
  });

  it('rechaza personas de otro plantel', async () => {
    const prisma = prismaBase();
    prisma.persona.count.mockResolvedValue(0);
    const { svc } = montar(prisma);
    await expect(
      svc.crear('t1', { nombre: 'Permiso', efecto: 'AUTORIZAR_SALIDA', personaIds: ['ajena'] }),
    ).rejects.toThrow('Hay personas que no son de este plantel.');
  });

  it('no crea un permiso de salida «para todos» desde plantilla', async () => {
    const { svc } = montar();
    await expect(svc.desdePlantilla('t1', 'permiso-salida-anticipada')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('crea desde plantilla recordando de cuál nació', async () => {
    const { svc, prisma } = montar();
    await svc.desdePlantilla('t1', 'salida-en-horario-de-clase');
    expect(prisma.reglaAcceso.create.mock.calls[0][0].data).toMatchObject({
      efecto: 'ALERTA_SALIDA',
      plantilla: 'salida-en-horario-de-clase',
      activa: true,
    });
  });

  it('el simulador prueba un borrador sin guardarlo y explica la traza', async () => {
    const { svc, prisma } = montar();
    const r = await svc.simular('t1', {
      tipoPersona: 'ALUMNO',
      nivel: 'PRIMARIA',
      sentido: 'SALIDA',
      fecha: '2026-11-24',
      hora: '10:30',
      borrador: {
        nombre: 'Vigilar salidas',
        efecto: 'ALERTA_SALIDA',
        sentido: 'SALIDA',
        horaDesde: '08:00',
        horaHasta: '13:00',
      },
    });
    expect(r.paso).toMatchObject({ hora: '10:30', diaSemana: 2, clasificacionBase: 'SALIDA' });
    expect(r.dictamen.alertas).toHaveLength(1);
    expect(r.dictamen.traza[0]).toMatchObject({ reglaId: '(borrador)', aplico: true });
    expect(prisma.reglaAcceso.create).not.toHaveBeenCalled();
  });

  it('el simulador juzga la entrada contra la jornada del nivel', async () => {
    const { svc } = montar(prismaBase([fila({ efecto: 'TOLERANCIA_ENTRADA', toleranciaMin: 20 })]));
    const r = await svc.simular('t1', {
      tipoPersona: 'ALUMNO',
      nivel: 'PRIMARIA',
      sentido: 'ENTRADA',
      fecha: '2026-11-24',
      hora: '08:15',
    });
    expect(r.paso.clasificacionBase).toBe('RETARDO');
    expect(r.paso.minutosTarde).toBe(15);
    expect(r.dictamen.clasificacion).toBe('ENTRADA');
  });
});

describe('AlertasAccesoService', () => {
  const quien = { id: 'u1', email: 'caseta@x.mx', nombre: 'Caseta', rol: 'OPERADOR', tenantId: 't1' } as const;

  it('atiende una alerta abierta con nota y autor', async () => {
    const prisma = prismaBase();
    prisma.alertaAcceso.findFirst.mockResolvedValue({ id: 'a1', estado: 'ABIERTA' });
    prisma.alertaAcceso.updateMany.mockResolvedValue({ count: 1 });
    prisma.alertaAcceso.findUnique.mockResolvedValue({ id: 'a1', estado: 'ATENDIDA' });
    const svc = new AlertasAccesoService(prisma as never);
    await svc.atender('t1', 'a1', { estado: 'ATENDIDA', nota: ' La recogió su mamá ' }, quien as never);
    expect(prisma.alertaAcceso.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1', estado: 'ABIERTA' },
      data: expect.objectContaining({
        estado: 'ATENDIDA',
        nota: 'La recogió su mamá',
        atendidaPorId: 'u1',
        atendidaPorNombre: 'Caseta',
      }),
    });
  });

  it('no deja atender dos veces y dice quién la atendió', async () => {
    const prisma = prismaBase();
    prisma.alertaAcceso.findFirst.mockResolvedValue({
      id: 'a1',
      estado: 'ATENDIDA',
      atendidaPorNombre: 'Dirección',
    });
    const svc = new AlertasAccesoService(prisma as never);
    await expect(svc.atender('t1', 'a1', { estado: 'DESCARTADA' }, quien as never)).rejects.toThrow(
      'Esta alerta ya fue atendida por Dirección.',
    );
  });

  it('si otro la atendió en el mismo instante, lo dice', async () => {
    const prisma = prismaBase();
    prisma.alertaAcceso.findFirst.mockResolvedValue({ id: 'a1', estado: 'ABIERTA' });
    prisma.alertaAcceso.updateMany.mockResolvedValue({ count: 0 });
    const svc = new AlertasAccesoService(prisma as never);
    await expect(svc.atender('t1', 'a1', { estado: 'ATENDIDA' }, quien as never)).rejects.toThrow(
      'Alguien más acaba de atender esta alerta.',
    );
  });

  it('el resumen cuenta las abiertas por severidad', async () => {
    const prisma = prismaBase();
    prisma.alertaAcceso.groupBy.mockResolvedValue([
      { severidad: 'URGENTE', _count: { _all: 2 } },
      { severidad: 'INFO', _count: { _all: 1 } },
    ]);
    prisma.alertaAcceso.count.mockResolvedValue(5);
    const svc = new AlertasAccesoService(prisma as never);
    expect(await svc.resumen('t1')).toEqual({
      abiertas: { INFO: 1, ATENCION: 0, URGENTE: 2 },
      totalAbiertas: 3,
      hoy: 5,
    });
  });
});
