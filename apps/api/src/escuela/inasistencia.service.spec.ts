import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InasistenciaService } from './inasistencia.service';

/**
 * El cableado del servicio, sin base de datos.
 *
 * Lo que se prueba aquí NO es la decisión —esa vive en `dominio/inasistencia`
 * y se prueba sola—, sino las cuatro traducciones que solo existen aquí y que
 * son justo donde un aviso falso se cuela:
 *
 *  1. Qué cuenta como «estuvo aquí» al leer los marcajes.
 *  2. Qué puertas entran al candado (las de salida, no).
 *  3. Contra qué instante se mide un día pasado.
 *  4. Que la cola se escribe con `skipDuplicates`, que es la idempotencia de
 *     verdad: la que aguanta dos ejecuciones simultáneas.
 */

const TENANT = 't1';
const ZONA_JORNADA = [
  { nivel: 'PREESCOLAR', entradaDesde: '08:15', entradaHasta: '08:45' },
  { nivel: 'PRIMARIA', entradaDesde: '07:30', entradaHasta: '08:00' },
  { nivel: 'SECUNDARIA', entradaDesde: '06:45', entradaHasta: '07:15' },
  { nivel: 'PREPARATORIA', entradaDesde: '06:45', entradaHasta: '07:15' },
];

function prismaMock(over: Record<string, any> = {}) {
  return {
    tenant: {
      findUnique: jest.fn().mockResolvedValue({ id: TENANT, configInasistencia: {} }),
      findMany: jest.fn(),
      update: jest.fn().mockResolvedValue({ id: TENANT }),
    },
    alumno: { findMany: jest.fn().mockResolvedValue([]) },
    // A2-EXPEDIENTE — `resumen()` resuelve aquí a quién llamar. Va en el mock
    // base y no solo en `over` para que el tipo lo tenga y las pruebas puedan
    // mirar CON QUÉ se llamó, que es donde vive el recorte del docente.
    tutor: { findMany: jest.fn().mockResolvedValue([]) },
    asistenciaMarcaje: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    justificante: { findMany: jest.fn().mockResolvedValue([]) },
    diaNoLaborable: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    puerta: { findMany: jest.fn().mockResolvedValue([]) },
    notificacion: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    ...over,
  };
}

const jornadaMock = () => ({ leer: jest.fn().mockResolvedValue({ niveles: ZONA_JORNADA }) });
const bitacoraMock = () => ({ registrar: jest.fn().mockResolvedValue(undefined) });
const configMock = (valores: Record<string, string> = {}) => ({
  get: jest.fn((k: string, def?: unknown) => valores[k] ?? def),
});

const armar = (prisma: any, extra: { config?: any; jornada?: any; bitacora?: any; docentes?: any } = {}) => {
  const jornada = extra.jornada ?? jornadaMock();
  const bitacora = extra.bitacora ?? bitacoraMock();
  const config = extra.config ?? configMock();
  const docentes = extra.docentes ?? {
    grupoIdsVigentes: jest.fn().mockResolvedValue([]),
  };
  const svc = new InasistenciaService(
    prisma as never,
    jornada as never,
    bitacora as never,
    config as never,
    docentes as never,
  );
  return { svc, jornada, bitacora, config, docentes };
};

const alumnoFila = (over: Record<string, any> = {}) => ({
  id: 'a1',
  nivel: 'PRIMARIA',
  activo: true,
  grupoId: 'g1',
  persona: { nombre: 'Renata Salgado' },
  grupo: { nombre: '3o Primaria B' },
  tutores: [{ tutorId: 'tu1', puedeConsentir: true }],
  ...over,
});

const puertaFila = (over: Record<string, any> = {}) => ({
  id: 'p1',
  nombre: 'Torniquete entrada',
  sitioId: 's1',
  sentido: 'ENTRADA',
  eventos: [{ ocurrioEn: new Date('2026-09-02T16:00:00.000Z') }],
  ...over,
});

describe('InasistenciaService.detectar', () => {
  it('exige que el plantel exista', async () => {
    const prisma = prismaMock({ tenant: { findUnique: jest.fn().mockResolvedValue(null) } });
    const { svc } = armar(prisma);
    await expect(svc.detectar('fantasma')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza una fecha que no es del calendario', async () => {
    const { svc } = armar(prismaMock());
    await expect(svc.detectar(TENANT, { fecha: '02-09-2026' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rechaza una tolerancia absurda', async () => {
    const { svc } = armar(prismaMock());
    await expect(svc.detectar(TENANT, { toleranciaMin: 5_000 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('un día pasado se mide contra su propio corte, no contra el reloj de hoy', async () => {
    // Con `new Date()` la salud de las puertas de hace meses diría que todos
    // los lectores llevan meses mudos y el informe saldría bloqueado siempre.
    const prisma = prismaMock({ alumno: { findMany: jest.fn().mockResolvedValue([]) } });
    const { svc } = armar(prisma);
    await svc.detectar(TENANT, { fecha: '2026-09-02' });

    const corte = prisma.puerta.findMany.mock.calls[0][0].select.eventos.where.ocurrioEn.lte;
    // El corte más tardío del día: preescolar, 08:45 + 90 min = 10:15 locales.
    expect(corte.toISOString()).toBe('2026-09-02T16:15:00.000Z');
  });

  it('solo un justificante APROBADO justifica la falta y apaga el aviso (decisión e)', async () => {
    // Uno por revisar o rechazado no puede entrar al mapa de «justificados»: la consulta lo recorta por estado.
    const prisma = prismaMock({ alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) } });
    const { svc } = armar(prisma);
    await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(prisma.justificante.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.justificante.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: TENANT,
      estado: 'APROBADO',
    });
  });

  it('el informe no repite la categoría del justificante: «Enfermedad» es dato de salud de un menor', async () => {
    // El informe de la detección lo leen administración, dirección y la plataforma; solo prefectura, control escolar,
    // administración y la familia ven la categoría (pedido de la coordinación, 05-12-2026). Aquí solo hace falta
    // saber que HAY un justificante aprobado, así que la consulta ni siquiera la trae.
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila({ eventos: [] })]) },
      justificante: { findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1', motivo: 'Enfermedad' }]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(prisma.justificante.findMany.mock.calls[0][0].select).toEqual({ alumnoId: true });
    const justificados = r.descartes.filter((d) => d.motivo === 'JUSTIFICADO');
    expect(justificados.length).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toMatch(/Enfermedad|Cita m[eé]dica|nota/i);
  });

  it('sábado y domingo no son faltas: el plantel no abre y nadie debe salir «ausente»', async () => {
    // El 21-nov-2026 (sábado) el informe decía «194 ausencias» y solo el
    // candado de concentración evitaba el aviso. Asistencia y el acumulado ya
    // daban el fin de semana por cerrado; la detección no.
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
    });
    const { svc } = armar(prisma);
    for (const fecha of ['2026-11-21', '2026-11-22']) {
      const r = await svc.detectar(TENANT, { fecha });
      expect(r.ausentes).toHaveLength(0);
      expect(r.descartes.map((d) => d.motivo)).toEqual(['DIA_NO_LABORABLE']);
      expect(r.diasNoLaborables).toHaveLength(1);
    }
    // Un viernes cualquiera sigue contando.
    const viernes = await svc.detectar(TENANT, { fecha: '2026-11-20' });
    expect(viernes.ausentes).toHaveLength(1);
  });

  it('CUALQUIER marcaje del día cuenta como «estuvo aquí», salida incluida', async () => {
    // Nadie sale del plantel sin haber entrado: si solo tenemos su salida es
    // que el lector de entrada se comió el paso, y avisar sería mentir.
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      asistenciaMarcaje: { groupBy: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]), findMany: jest.fn().mockResolvedValue([]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    // La consulta no filtra por clasificación ni por sentido: es deliberado.
    const where = prisma.asistenciaMarcaje.groupBy.mock.calls[0][0].where;
    expect(where.clasificacion).toBeUndefined();
    expect(where.sentido).toBeUndefined();
    expect(r.ausentes).toHaveLength(0);
    expect(r.conEntrada).toBe(1);
  });

  it('una puerta de SALIDA muda no entra al candado', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: {
        findMany: jest.fn().mockResolvedValue([
          puertaFila(),
          puertaFila({
            id: 'p2',
            nombre: 'Torniquete salida',
            sentido: 'SALIDA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T21:00:00.000Z') }],
          }),
        ]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(r.candados.puertas.verde).toBe(true);
    expect(r.avisables).toHaveLength(1);
  });

  it('esa misma puerta muda, si fuera de ENTRADA, apagaría el aviso', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: {
        findMany: jest.fn().mockResolvedValue([
          puertaFila(),
          puertaFila({
            id: 'p2',
            nombre: 'Torniquete primaria',
            sentido: 'ENTRADA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T21:00:00.000Z') }],
          }),
        ]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(r.candados.puertas.verde).toBe(false);
    expect(r.avisables).toHaveLength(0);
    expect(r.bloqueados[0].motivo).toBe('PUERTAS_EN_RIESGO');
  });

  it('con esa puerta muda, a quien siempre entra por otra sí se le avisa', async () => {
    const marcajes = jest.fn().mockResolvedValue([{ alumnoId: 'a1', evento: { puertaId: 'p1' } }]);
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      asistenciaMarcaje: { groupBy: jest.fn().mockResolvedValue([]), findMany: marcajes },
      puerta: {
        findMany: jest.fn().mockResolvedValue([
          puertaFila(),
          puertaFila({
            id: 'p2',
            nombre: 'Torniquete primaria',
            sentido: 'ENTRADA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T21:00:00.000Z') }],
          }),
        ]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(r.candados.puertas.verde).toBe(false);
    expect(r.bloqueados.filter((b) => b.motivo === 'PUERTAS_EN_RIESGO')).toHaveLength(0);
    // La costumbre se lee del torniquete y de los días ANTERIORES: hoy no cuenta.
    const where = marcajes.mock.calls[0][0].where;
    expect(where.origen).toBe('TORNIQUETE');
    expect(where.ocurrioEn.lt.toISOString()).toBe('2026-09-02T06:00:00.000Z');
  });

  it('el tutor del aviso es el que puede consentir, y es determinista', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02' });

    expect(r.avisables[0].tutorId).toBe('tu1');
    const orden = prisma.alumno.findMany.mock.calls[0][0].select.tutores.orderBy;
    expect(orden).toEqual([{ puedeConsentir: 'desc' }, { tutorId: 'asc' }]);
  });

  it('fusiona puertas ignoradas persistidas con las del DTO', async () => {
    const prisma = prismaMock({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: TENANT,
          configInasistencia: { puertasIgnoradas: ['p2'] },
        }),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: {
        findMany: jest.fn().mockResolvedValue([
          puertaFila(),
          puertaFila({
            id: 'p2',
            nombre: 'Primaria muda',
            sentido: 'ENTRADA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T12:00:00.000Z') }],
          }),
          puertaFila({
            id: 'p3',
            nombre: 'Secundaria muda',
            sentido: 'ENTRADA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T12:00:00.000Z') }],
          }),
        ]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02', puertasIgnoradas: ['p3'] });

    expect(r.candados.puertas.verde).toBe(true);
    expect(r.avisables).toHaveLength(1);
  });
});

describe('InasistenciaService.ejecutar', () => {
  const conUnAusente = () =>
    prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
      notificacion: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        groupBy: jest.fn().mockResolvedValue([]),
      },
    });

  it('encola en PENDIENTE, con la clave del día y SIN elegir canal', async () => {
    const prisma = conUnAusente();
    const { svc } = armar(prisma);
    const r = await svc.ejecutar(TENANT, { fecha: '2026-09-02' });

    const { data, skipDuplicates } = prisma.notificacion.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data[0]).toMatchObject({
      tenantId: TENANT,
      tutorId: 'tu1',
      alumnoId: 'a1',
      tipo: 'INASISTENCIA',
      estado: 'PENDIENTE',
      claveUnica: 'inasistencia:a1:2026-09-02',
    });
    // El canal lo decide S1-AVISOS con la preferencia de la familia.
    expect('canal' in data[0]).toBe(false);
    expect(data[0].titulo).toContain('Renata Salgado');
    expect(r.encolados).toBe(1);
  });

  it('lo que el índice único rechaza se reporta, no se pierde', async () => {
    const prisma = conUnAusente();
    prisma.notificacion.createMany = jest.fn().mockResolvedValue({ count: 0 });
    const { svc } = armar(prisma);
    const r = await svc.ejecutar(TENANT, { fecha: '2026-09-02' });

    expect(r.encolados).toBe(0);
    expect(r.duplicadosEvitados).toBe(1);
  });

  it('con los candados cerrados no toca la cola siquiera', async () => {
    const prisma = conUnAusente();
    prisma.puerta.findMany = jest.fn().mockResolvedValue([
      puertaFila(),
      puertaFila({
        id: 'p2',
        nombre: 'Primaria',
        eventos: [{ ocurrioEn: new Date('2026-09-01T12:00:00.000Z') }],
      }),
    ]);
    const { svc } = armar(prisma);
    const r = await svc.ejecutar(TENANT, { fecha: '2026-09-02' });

    expect(prisma.notificacion.createMany).not.toHaveBeenCalled();
    expect(r.encolados).toBe(0);
  });

  it('deja rastro en bitácora aunque no se haya mandado nada', async () => {
    const prisma = conUnAusente();
    prisma.puerta.findMany = jest.fn().mockResolvedValue([
      puertaFila(),
      puertaFila({
        id: 'p2',
        nombre: 'Primaria',
        eventos: [{ ocurrioEn: new Date('2026-09-01T12:00:00.000Z') }],
      }),
    ]);
    const bitacora = bitacoraMock();
    const { svc } = armar(prisma, { bitacora });
    await svc.ejecutar(TENANT, { fecha: '2026-09-02' });

    const entrada = bitacora.registrar.mock.calls[0][0];
    // No comparte clave con el interceptor: esta guarda el veredicto.
    expect(entrada.accion).toBe('inasistencia.resultado');
    expect(entrada.detalle.porMotivo).toEqual({ PUERTAS_EN_RIESGO: 1 });
    expect(entrada.detalle.candadoPuertas.verde).toBe(false);
    expect(entrada.detalle.candadoPuertas.enRiesgo).toEqual(['Primaria']);
  });
});

describe('el trabajo programado', () => {
  it('está apagado si nadie lo enciende', async () => {
    const prisma = prismaMock();
    const { svc } = armar(prisma, { config: configMock() });
    await svc.trabajoProgramado();
    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
  });

  it('encendido, recorre los planteles y un fallo no tumba al resto', async () => {
    const prisma = prismaMock({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ id: TENANT }),
        findMany: jest.fn().mockResolvedValue([{ id: 't1' }, { id: 't2' }]),
      },
      alumno: {
        findMany: jest
          .fn()
          .mockRejectedValueOnce(new Error('base caída'))
          .mockResolvedValue([]),
      },
    });
    const { svc } = armar(prisma, { config: configMock({ INASISTENCIA_AUTOMATICA: 'true' }) });
    await expect(svc.trabajoProgramado()).resolves.toBeUndefined();
    expect(prisma.alumno.findMany).toHaveBeenCalledTimes(2);
  });
});

describe('candados persistidos', () => {
  it('404 si el plantel no existe al leer', async () => {
    const prisma = prismaMock({
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const { svc } = armar(prisma);
    await expect(svc.leerCandados('fantasma')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ignora configInasistencia malformado y devuelve lista vacía', async () => {
    const prisma = prismaMock({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: TENANT,
          configInasistencia: { puertasIgnoradas: 'no-es-array' },
        }),
      },
    });
    const { svc } = armar(prisma);
    await expect(svc.leerCandados(TENANT)).resolves.toEqual({ puertasIgnoradas: [] });
  });

  it('lee la lista del JSON del tenant', async () => {
    const prisma = prismaMock({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: TENANT,
          configInasistencia: { puertasIgnoradas: ['p1', 'p2'] },
        }),
        findMany: jest.fn(),
        update: jest.fn(),
      },
    });
    const { svc } = armar(prisma);
    await expect(svc.leerCandados(TENANT)).resolves.toEqual({
      puertasIgnoradas: ['p1', 'p2'],
    });
  });

  it('rechaza ids que no son puertas del plantel', async () => {
    const prisma = prismaMock({
      puerta: {
        findMany: jest.fn().mockResolvedValue([{ id: 'p1' }]),
      },
    });
    const { svc } = armar(prisma);
    await expect(svc.guardarCandados(TENANT, ['p1', 'fantasma'])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });

  it('persiste la lista deduplicada', async () => {
    const prisma = prismaMock({
      puerta: {
        findMany: jest.fn().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.guardarCandados(TENANT, ['p1', 'p1', ' p2 ']);

    expect(r).toEqual({ puertasIgnoradas: ['p1', 'p2'] });
    expect(prisma.tenant.update).toHaveBeenCalledWith({
      where: { id: TENANT },
      data: { configInasistencia: { puertasIgnoradas: ['p1', 'p2'] } },
    });
  });

  it('persiste lista vacía cuando ops quita todas las puertas ignoradas', async () => {
    const prisma = prismaMock();
    const { svc } = armar(prisma);
    const r = await svc.guardarCandados(TENANT, []);

    expect(r).toEqual({ puertasIgnoradas: [] });
    expect(prisma.puerta.findMany).not.toHaveBeenCalled();
    expect(prisma.tenant.update).toHaveBeenCalledWith({
      where: { id: TENANT },
      data: { configInasistencia: { puertasIgnoradas: [] } },
    });
  });

  it('fusiona persistidas y DTO sin duplicar ids', async () => {
    const prisma = prismaMock({
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: TENANT,
          configInasistencia: { puertasIgnoradas: ['p2', 'p2'] },
        }),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: {
        findMany: jest.fn().mockResolvedValue([
          puertaFila(),
          puertaFila({
            id: 'p2',
            nombre: 'Primaria muda',
            sentido: 'ENTRADA',
            eventos: [{ ocurrioEn: new Date('2026-09-01T12:00:00.000Z') }],
          }),
        ]),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.detectar(TENANT, { fecha: '2026-09-02', puertasIgnoradas: ['p2', 'p3'] });

    expect(r.candados.puertas.verde).toBe(true);
    expect(r.avisables).toHaveLength(1);
  });
});

describe('siembra del calendario', () => {
  it('propone el ciclo entero y no pisa lo que el colegio ya cargó', async () => {
    const prisma = prismaMock({
      diaNoLaborable: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 30 }),
      },
    });
    const { svc } = armar(prisma);
    const r = await svc.sembrarCalendario(TENANT);

    expect(prisma.diaNoLaborable.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
    expect(r.insertados).toBe(30);
    // Base vacía: no había nada que ya existiera. Antes esto afirmaba
    // `propuestos - insertados`, que sobre una base vacía daba 8 «ya existían»
    // salidos de la nada — la resta contaba como «ya estaba» todo lo que el
    // insert no metiera. Ahora `yaExistian` lo dice la lectura previa.
    expect(r.yaExistian).toBe(0);
    expect(r.porOrigen.LEY).toBe(7);
    expect(r.porConfirmar.every((d: { origen: string }) => d.origen !== 'LEY')).toBe(true);
  });

  /* ────────────────────────────────────────────────────────────────────────
     La idempotencia de esta siembra NO la daba `skipDuplicates`, aunque el
     docstring lo prometía y la prueba de arriba lo comprobaba.

     El índice es `(tenantId, fecha, nivel)` y el calendario oficial entero va
     con `nivel: null`, porque un festivo de ley no es de un nivel. En Postgres
     dos NULL no son iguales: no hay conflicto que saltarse. Comprobado contra
     la base, no deducido — con `nivel` nulo quedan dos filas del mismo día;
     con `nivel` puesto, una.

     Duele tarde: `DiaNoLaborable` decide qué día cuenta como falta, así que un
     calendario duplicado no se ve el día que se duplica, se ve semanas después
     en el informe de un niño.
     ──────────────────────────────────────────────────────────────────────── */
  it('no vuelve a sembrar los días que ya están, aunque su nivel sea nulo', async () => {
    // Las fechas que se dan por ya cargadas se toman de la propuesta real, no
    // a mano: si mañana cambia el calendario oficial, la prueba sigue midiendo
    // lo que dice medir en vez de pasar sola porque inyectó dos días que ya no
    // se proponen. El fallo silencioso es el enemigo aquí.
    const primeraPasada = prismaMock();
    await armar(primeraPasada).svc.sembrarCalendario(TENANT);
    const propuesta: Array<{ fecha: Date }> =
      primeraPasada.diaNoLaborable.createMany.mock.calls[0][0].data;
    const yaCargadas = [propuesta[0].fecha, propuesta[propuesta.length - 1].fecha];

    const prisma = prismaMock({
      diaNoLaborable: {
        findMany: jest.fn().mockResolvedValue(yaCargadas.map((fecha) => ({ fecha }))),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    });
    const r = await armar(prisma).svc.sembrarCalendario(TENANT);

    const enviados: Array<{ fecha: Date }> = prisma.diaNoLaborable.createMany.mock.calls[0][0].data;
    const fechas = enviados.map((d) => d.fecha.toISOString().slice(0, 10));

    for (const f of yaCargadas) expect(fechas).not.toContain(f.toISOString().slice(0, 10));
    expect(enviados).toHaveLength(r.propuestos - 2);
    expect(r.yaExistian).toBe(2);
  });

  it('pregunta solo por los días sin nivel: una suspensión de preescolar no tapa el festivo', async () => {
    const prisma = prismaMock();
    const { svc } = armar(prisma);
    await svc.sembrarCalendario(TENANT);

    // Si el `where` no acotara `nivel: null`, una suspensión que el colegio
    // cargó para un solo nivel contaría como «ese día ya está» y el festivo
    // nacional no llegaría a sembrarse nunca.
    expect(prisma.diaNoLaborable.findMany.mock.calls[0][0].where.nivel).toBeNull();
  });

  /* ────────────────────────────────────────────────────────────────────────
     La lectura previa arregla la resiembra, pero deja una ventana: dos
     siembras a la vez leen las dos «no está» y las dos insertan. El índice no
     las salva —van con `nivel` nulo, y dos NULL no chocan— y con `cuid()`
     tampoco chocarían por la primaria, porque cada corrida traería el suyo.

     Comprobado en la base contra un día que ya estaba cargado:

         ids `cuid()` distintos  → 3 filas
         id determinista         → 2 filas

     De ahí que la prueba mire el `id` y no el `skipDuplicates`: la bandera ya
     estaba puesta cuando el defecto existía, así que no distingue nada.
     ──────────────────────────────────────────────────────────────────────── */
  it('da a cada día un id determinista, para que dos siembras a la vez choquen por la primaria', async () => {
    const primera = prismaMock();
    await armar(primera).svc.sembrarCalendario(TENANT);
    const segunda = prismaMock();
    await armar(segunda).svc.sembrarCalendario(TENANT);

    const ids = (fake: ReturnType<typeof prismaMock>): string[] =>
      fake.diaNoLaborable.createMany.mock.calls[0][0].data.map((d: { id: string }) => d.id);

    // Mismo día, mismo id: es lo único que hace chocar a las dos corridas.
    expect(ids(segunda)).toEqual(ids(primera));
    // Y ninguno se quedó sin él, que sería volver al `cuid()` en silencio.
    expect(ids(primera).every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    // Dentro de una corrida tampoco se repiten: si el id colapsara dos días
    // distintos, `skipDuplicates` se comería el segundo y el calendario
    // saldría corto en vez de duplicado.
    expect(new Set(ids(primera)).size).toBe(ids(primera).length);
  });

  it('mete el tenant en el id: dos colegios no se pisan el mismo festivo', async () => {
    const prisma = prismaMock();
    await armar(prisma).svc.sembrarCalendario(TENANT);
    const ids: string[] = prisma.diaNoLaborable.createMany.mock.calls[0][0].data.map(
      (d: { id: string }) => d.id,
    );

    // Sin el tenant, el id sería global y la siembra del segundo colegio
    // chocaría con la del primero: se quedaría sin calendario y el informe
    // diría que ya lo tenía.
    expect(ids.every((id) => id.includes(TENANT))).toBe(true);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   A2-EXPEDIENTE — el teléfono de la lista de llamadas

   `detalle` existe, dicho por el propio servidor, como «lista corta para que
   dirección pueda llamar por teléfono», y durante meses no llevó ningún
   teléfono: nombre, grupo, nivel y hora de corte. Ahora lo lleva, y con eso
   `resumen()` pasa a servir un dato personal de un adulto.

   Lo que estas pruebas sujetan, por orden de gravedad:

   1. **Que el recorte del docente siga apretado.** El teléfono se consulta
      DESPUÉS de filtrar por `grupoIdsVigentes()`. Es una cuestión de orden de
      líneas, no de tipos, así que el typecheck no la ve: si alguien mueve la
      consulta encima del filtro, el informe seguiría enseñando los nombres
      correctos —el `detalle` se arma sobre la lista recortada— y en cambio
      habría pedido a la base los teléfonos del plantel entero. La prueba mira
      lo que se le pidió a Prisma, no lo que salió por la respuesta.
   2. **Que «sin tutor» y «sin número» no se confundan.** Son dos averías
      distintas del expediente y la pantalla las dice distinto.
   ══════════════════════════════════════════════════════════════════════════ */

// Rectoría entra como dirección y ve el plantel entero; la dirección de un nivel o carrera se prueba aparte (05-12-2026, a).
const DIRECTORA = {
  id: 'u-dir',
  email: 'dir@x.mx',
  rol: 'DIRECTOR' as const,
  rolReal: 'RECTOR' as const,
  tenantId: TENANT,
};
const MAESTRA = { id: 'u-doc', email: 'doc@x.mx', rol: 'DOCENTE' as const, tenantId: TENANT };

const tutorFila = (over: Record<string, any> = {}) => ({
  id: 'tu1',
  nombre: 'Marisol Salgado',
  telefono: '+52 222 111 2233',
  ...over,
});

/** Un plantel con dos ausentes de dos grupos distintos, cada uno con su tutor. */
function prismaConDosAusentes(tutores: any[] = [tutorFila(), tutorFila({ id: 'tu2', nombre: 'Óscar Bermúdez', telefono: '+52 222 999 8877' })]) {
  return prismaMock({
    alumno: {
      findMany: jest.fn().mockResolvedValue([
        alumnoFila(),
        alumnoFila({
          id: 'a2',
          grupoId: 'g2',
          persona: { nombre: 'Ismael Cortés' },
          grupo: { nombre: '5o Primaria A' },
          tutores: [{ tutorId: 'tu2', puedeConsentir: true }],
        }),
      ]),
    },
    puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
    tutor: { findMany: jest.fn().mockResolvedValue(tutores) },
  });
}

describe('InasistenciaService.resumen — el teléfono del tutor', () => {
  it('cada ausente llega con a quién llamar y a qué número', async () => {
    const prisma = prismaConDosAusentes();
    const { svc } = armar(prisma);
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, DIRECTORA);

    expect(r.detalle).toHaveLength(2);
    const renata = r.detalle.find((d) => d.alumnoId === 'a1');
    expect(renata?.tutor).toEqual({
      id: 'tu1',
      nombre: 'Marisol Salgado',
      telefono: '+52 222 111 2233',
    });
  });

  it('EL LÍMITE: al docente solo se le piden los teléfonos de sus grupos vigentes', async () => {
    const prisma = prismaConDosAusentes();
    const { svc } = armar(prisma, {
      // Da g1 y no g2: Ismael no es alumno suyo.
      docentes: { grupoIdsVigentes: jest.fn().mockResolvedValue(['g1']) },
    });
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, MAESTRA);

    // La lista se recortó, como siempre.
    expect(r.detalle.map((d) => d.alumnoId)).toEqual(['a1']);

    // Y —esto es lo que se rompe si alguien sube la consulta por encima del
    // filtro— el id del tutor de la otra familia no llegó ni a pedirse. Sin
    // esta comprobación la fuga sería invisible: el `detalle` saldría igual.
    expect(prisma.tutor.findMany).toHaveBeenCalledTimes(1);
    const where = prisma.tutor.findMany.mock.calls[0][0].where;
    expect(where.id.in).toEqual(['tu1']);
    expect(where.id.in).not.toContain('tu2');
    // Y nunca fuera de su plantel, aunque el id ya sea único.
    expect(where.tenantId).toBe(TENANT);
  });

  it('A-21: con `soloMios` el docente cuenta solo los grupos donde DA clase, no los de su titularidad', async () => {
    const prisma = prismaConDosAusentes();
    // Ve g1 y g2 (da una, es titular de la otra), pero solo da g1.
    const grupoIdsVigentes = jest.fn().mockResolvedValue(['g1', 'g2']);
    const grupoIdsQueDa = jest.fn().mockResolvedValue(['g1']);
    const { svc } = armar(prisma, { docentes: { grupoIdsVigentes, grupoIdsQueDa } });

    const todo = await svc.resumen(TENANT, { fecha: '2026-09-02' }, MAESTRA);
    expect(todo.ausencias).toBe(2);

    const mios = await svc.resumen(TENANT, { fecha: '2026-09-02' }, MAESTRA, { soloMios: true });
    expect(mios.ausencias).toBe(1);
    expect(mios.detalle.map((d) => d.alumnoId)).toEqual(['a1']);
    // El teléfono de la otra familia tampoco se pide.
    const where = prisma.tutor.findMany.mock.calls.at(-1)![0].where;
    expect(where.id.in).toEqual(['tu1']);
  });

  it('`soloMios` no recorta a dirección: ve el plantel como siempre', async () => {
    const prisma = prismaConDosAusentes();
    const grupoIdsQueDa = jest.fn();
    const { svc } = armar(prisma, { docentes: { grupoIdsVigentes: jest.fn(), grupoIdsQueDa } });

    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, DIRECTORA, { soloMios: true });

    expect(r.ausencias).toBe(2);
    expect(grupoIdsQueDa).not.toHaveBeenCalled();
  });

  it('al docente sí se le da el teléfono de SUS alumnos: el expediente ya se lo daba', async () => {
    // No es información nueva para él —`expediente.service.ts` le entrega
    // `familia.tutores` con teléfono para los alumnos de sus grupos vigentes,
    // y le omite el dinero y las firmas, no los contactos—. El recorte es el
    // mismo `grupoIdsVigentes()` en los dos sitios.
    const prisma = prismaConDosAusentes();
    const { svc } = armar(prisma, {
      docentes: { grupoIdsVigentes: jest.fn().mockResolvedValue(['g1']) },
    });
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, MAESTRA);

    expect(r.detalle[0].tutor?.telefono).toBe('+52 222 111 2233');
  });

  it('un alumno sin ningún tutor llega con `tutor: null`, no con un teléfono vacío', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila({ tutores: [] })]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
      tutor: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, DIRECTORA);

    expect(r.detalle[0].tutor).toBeNull();
    // Sin ids que resolver no se va a la base a por nada.
    expect(prisma.tutor.findMany).not.toHaveBeenCalled();
  });

  it('un tutor sin número capturado no es lo mismo que un alumno sin tutor', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
      tutor: { findMany: jest.fn().mockResolvedValue([tutorFila({ telefono: null })]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, DIRECTORA);

    // Hay a quién llamar y consta su nombre; lo que falta es el número, que se
    // arregla en el expediente y no dejando la fila muda.
    expect(r.detalle[0].tutor?.nombre).toBe('Marisol Salgado');
    expect(r.detalle[0].tutor?.telefono).toBeNull();
  });

  it('un día sin ausentes no consulta ningún teléfono', async () => {
    const prisma = prismaMock({
      alumno: { findMany: jest.fn().mockResolvedValue([alumnoFila()]) },
      asistenciaMarcaje: { groupBy: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]), findMany: jest.fn().mockResolvedValue([]) },
      puerta: { findMany: jest.fn().mockResolvedValue([puertaFila()]) },
      tutor: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const { svc } = armar(prisma);
    const r = await svc.resumen(TENANT, { fecha: '2026-09-02' }, DIRECTORA);

    expect(r.detalle).toHaveLength(0);
    expect(prisma.tutor.findMany).not.toHaveBeenCalled();
  });
});
