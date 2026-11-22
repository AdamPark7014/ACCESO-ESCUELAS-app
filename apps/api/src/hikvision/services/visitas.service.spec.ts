import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { VisitasService, conOffset } from './visitas.service';
import { estadoEfectivo, tieneOffsetLocal } from './visitas.estado';
import { HctError } from '@hik/client';

function prismaMock() {
  return {
    visita: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

function hctMock(api: Record<string, jest.Mock> = {}) {
  return {
    configurado: true,
    api: {
      paseTemporal: jest.fn(),
      borrarPaseTemporal: jest.fn(),
      ...api,
    },
  };
}

describe('VisitasService', () => {
  it('rechaza hasta <= desde antes de tocar BD ni HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);

    await expect(
      svc.crear('t1', {
        nombre: 'Ana',
        desde: '2026-08-20T18:00:00-06:00',
        hasta: '2026-08-20T10:00:00-06:00',
        accessLevelIds: ['al-1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.visita.create).not.toHaveBeenCalled();
    expect(hct.api.paseTemporal).not.toHaveBeenCalled();
  });

  it('crea visita, pide pase a HCT y devuelve QR sin persistirlo', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.create.mockResolvedValue({
      id: 'v1',
      tenantId: 't1',
      nombre: 'José Ruiz',
      aperturas: 4,
      estado: 'PROGRAMADA',
    });
    prisma.visita.update.mockResolvedValue({
      id: 'v1',
      hctTempAuthId: 'pase-9',
      estado: 'ACTIVA',
      respaldoPin: '1234',
    });
    hct.api.paseTemporal.mockResolvedValue({
      id: 'pase-9',
      password: '1234',
      code: 'QR_BASE64_NO_GUARDAR',
    });

    const svc = new VisitasService(prisma as never, hct as never);
    const out = await svc.crear('t1', {
      nombre: 'José Ruiz',
      desde: '2026-08-20T10:00:00-06:00',
      hasta: '2026-08-20T18:00:00-06:00',
      accessLevelIds: ['al-1'],
    });

    expect(hct.api.paseTemporal).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Jose_Ruiz', openCount: 4 }),
    );
    expect(prisma.visita.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          hctTempAuthId: 'pase-9',
          respaldoPin: '1234',
          estado: 'ACTIVA',
        }),
      }),
    );
    expect(out.qrBase64).toBe('QR_BASE64_NO_GUARDAR');
    const dataUpdate = prisma.visita.update.mock.calls[0][0].data;
    expect(dataUpdate).not.toHaveProperty('qrBase64');
    expect(dataUpdate).not.toHaveProperty('code');
  });

  it('propaga HctError si HCT falla al emitir el pase', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.create.mockResolvedValue({
      id: 'v2',
      aperturas: 4,
      estado: 'PROGRAMADA',
    });
    hct.api.paseTemporal.mockRejectedValue(
      new HctError('VMS001', 'plataforma VMS', '/temp', 'cuota agotada'),
    );

    const svc = new VisitasService(prisma as never, hct as never);
    await expect(
      svc.crear('t1', {
        nombre: 'Ana',
        desde: '2026-08-20T10:00:00-06:00',
        hasta: '2026-08-20T18:00:00-06:00',
        accessLevelIds: ['al-1'],
      }),
    ).rejects.toMatchObject({ errorCode: 'VMS001', name: 'HctError' });
  });

  it('cancelar marca CANCELADA aunque borrarPaseTemporal falle en HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.findFirst.mockResolvedValue({
      id: 'v3',
      tenantId: 't1',
      hctTempAuthId: 'pase-x',
      estado: 'ACTIVA',
    });
    hct.api.borrarPaseTemporal.mockRejectedValue(new Error('ya no existe'));
    prisma.visita.update.mockResolvedValue({ id: 'v3', estado: 'CANCELADA' });

    const svc = new VisitasService(prisma as never, hct as never);
    const out = await svc.cancelar('t1', 'v3');

    expect(out.estado).toBe('CANCELADA');
    expect(prisma.visita.update).toHaveBeenCalled();
  });

  it('cancelar lanza NotFound si la visita no es del tenant', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.findFirst.mockResolvedValue(null);
    const svc = new VisitasService(prisma as never, hct as never);

    await expect(svc.cancelar('t1', 'inexistente')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rechaza fechas ISO inválidas antes de BD/HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);

    await expect(
      svc.crear('t1', {
        nombre: 'Ana',
        desde: 'no-es-fecha',
        hasta: '2026-08-20T18:00:00-06:00',
        accessLevelIds: ['al-1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.visita.create).not.toHaveBeenCalled();
  });

  it('sanea nombre vacío/diacríticos a Visitante y trunca a 32', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.create.mockResolvedValue({
      id: 'v4',
      aperturas: 2,
      estado: 'PROGRAMADA',
    });
    prisma.visita.update.mockResolvedValue({ id: 'v4', estado: 'ACTIVA' });
    hct.api.paseTemporal.mockResolvedValue({
      id: 'pase-4',
      password: '9999',
      code: 'QR',
    });

    const svc = new VisitasService(prisma as never, hct as never);
    // Solo marcas de acento → quedan vacías tras NFD + strip → Visitante.
    await svc.crear('t1', {
      nombre: '\u0301\u0301\u0301',
      desde: '2026-08-20T10:00:00-06:00',
      hasta: '2026-08-20T18:00:00-06:00',
      aperturas: 2,
      accessLevelIds: ['al-1'],
    });
    expect(hct.api.paseTemporal).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Visitante', openCount: 2 }),
    );

    hct.api.paseTemporal.mockClear();
    prisma.visita.create.mockResolvedValue({
      id: 'v5',
      aperturas: 4,
      estado: 'PROGRAMADA',
    });
    prisma.visita.update.mockResolvedValue({ id: 'v5', estado: 'ACTIVA' });
    const largo = 'Nombre_Muy_Largo_Que_Excede_Treinta_Y_Dos_Chars';
    await svc.crear('t1', {
      nombre: largo,
      desde: '2026-08-20T10:00:00-06:00',
      hasta: '2026-08-20T18:00:00-06:00',
      accessLevelIds: ['al-1'],
    });
    const enviado = hct.api.paseTemporal.mock.calls[0][0].name as string;
    expect(enviado.length).toBeLessThanOrEqual(32);
    expect(enviado).toBe(largo.slice(0, 32));
  });

  it('cancelar sin hctTempAuthId no llama a HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.findFirst.mockResolvedValue({
      id: 'v6',
      tenantId: 't1',
      hctTempAuthId: null,
      estado: 'PROGRAMADA',
    });
    prisma.visita.update.mockResolvedValue({ id: 'v6', estado: 'CANCELADA' });

    const svc = new VisitasService(prisma as never, hct as never);
    await svc.cancelar('t1', 'v6');

    expect(hct.api.borrarPaseTemporal).not.toHaveBeenCalled();
    expect(prisma.visita.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: 'CANCELADA' } }),
    );
  });

  /* ── Ciclo de vida: offset, caducidad, consumir, reintentar ─────────── */

  it('reenvía a HCT las fechas con su offset local, nunca con «Z»', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.create.mockResolvedValue({ id: 'v7', aperturas: 4, estado: 'PROGRAMADA' });
    prisma.visita.update.mockResolvedValue({ id: 'v7', estado: 'ACTIVA' });
    hct.api.paseTemporal.mockResolvedValue({ id: 'p7', password: '1', code: 'QR' });
    const svc = new VisitasService(prisma as never, hct as never);

    await svc.crear('t1', {
      nombre: 'Ana',
      desde: '2026-08-20T10:00:00-06:00',
      hasta: '2026-08-20T18:00:00-06:00',
      accessLevelIds: ['al-1'],
    });
    const enviado = hct.api.paseTemporal.mock.calls[0][0];
    expect(enviado.startTime).toBe('2026-08-20T10:00:00-06:00');
    expect(enviado.endTime).toBe('2026-08-20T18:00:00-06:00');
    expect(enviado.startTime).not.toMatch(/Z$/);
  });

  it('rechaza fechas en UTC con «Z» antes de tocar BD ni HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);
    await expect(
      svc.crear('t1', {
        nombre: 'Ana',
        desde: '2026-08-20T16:00:00Z',
        hasta: '2026-08-21T00:00:00Z',
        accessLevelIds: ['al-1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.visita.create).not.toHaveBeenCalled();
    expect(hct.api.paseTemporal).not.toHaveBeenCalled();
  });

  it('listar pone EXPIRADA a los pases vivos cuya hora ya pasó, solo del tenant', async () => {
    const prisma = prismaMock();
    prisma.visita.findMany.mockResolvedValue([{ id: 'v', estado: 'ACTIVA', respaldoPin: '5555' }]);
    const svc = new VisitasService(prisma as never, hctMock() as never);
    const ahora = new Date('2026-11-22T10:00:00-06:00');

    const lista = await svc.listar('t1', ahora);
    // La clave de respaldo nunca viaja en el listado.
    expect(lista[0].respaldoPin).toBeNull();

    expect(prisma.visita.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', estado: { in: ['PROGRAMADA', 'ACTIVA'] }, hasta: { lte: ahora } },
      data: { estado: 'EXPIRADA' },
    });
    expect(prisma.visita.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' }, take: 200 }),
    );
  });

  it('consumir marca CONSUMIDA y revoca el pase en HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.visita.findFirst.mockResolvedValue({
      id: 'v8',
      estado: 'ACTIVA',
      hctTempAuthId: 'p8',
      hasta: new Date('2099-01-01T00:00:00Z'),
    });
    prisma.visita.update.mockResolvedValue({ id: 'v8', estado: 'CONSUMIDA' });
    const svc = new VisitasService(prisma as never, hct as never);

    const out = await svc.consumir('t1', 'v8');
    expect(out.estado).toBe('CONSUMIDA');
    expect(hct.api.borrarPaseTemporal).toHaveBeenCalledWith('p8');
    expect(prisma.visita.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: 'CONSUMIDA' } }),
    );
  });

  it('consumir rechaza un pase sin código o ya vencido, sin llamar a HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);

    prisma.visita.findFirst.mockResolvedValue({
      id: 'v9',
      estado: 'PROGRAMADA',
      hctTempAuthId: null,
      hasta: new Date('2099-01-01T00:00:00Z'),
    });
    await expect(svc.consumir('t1', 'v9')).rejects.toBeInstanceOf(ConflictException);

    prisma.visita.findFirst.mockResolvedValue({
      id: 'v10',
      estado: 'ACTIVA',
      hctTempAuthId: 'p10',
      hasta: new Date('2000-01-01T00:00:00Z'),
    });
    await expect(svc.consumir('t1', 'v10')).rejects.toBeInstanceOf(ConflictException);
    expect(hct.api.borrarPaseTemporal).not.toHaveBeenCalled();
    expect(prisma.visita.update).not.toHaveBeenCalled();
  });

  it('reintentar pide el código otra vez con offset y no guarda el QR', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const ahora = new Date('2026-11-22T16:00:00Z');
    prisma.visita.findFirst.mockResolvedValue({
      id: 'v11',
      nombre: 'Proveedor Gas',
      aperturas: 4,
      estado: 'PROGRAMADA',
      hctTempAuthId: null,
      desde: new Date('2026-11-22T15:00:00Z'),
      hasta: new Date('2026-11-22T20:00:00Z'),
    });
    hct.api.paseTemporal.mockResolvedValue({ id: 'p11', password: '4321', code: 'QR11' });
    prisma.visita.update.mockResolvedValue({ id: 'v11', estado: 'ACTIVA', hctTempAuthId: 'p11' });
    const svc = new VisitasService(prisma as never, hct as never);

    const out = await svc.reintentar('t1', 'v11', ['al-1'], '-06:00', ahora);

    const enviado = hct.api.paseTemporal.mock.calls[0][0];
    // El inicio ya pasó: arranca «ahora», en hora del plantel.
    expect(enviado.startTime).toBe('2026-11-22T10:00:00-06:00');
    expect(enviado.endTime).toBe('2026-11-22T14:00:00-06:00');
    expect(enviado.alIds).toEqual(['al-1']);
    expect(out.qrBase64).toBe('QR11');
    expect(prisma.visita.update.mock.calls[0][0].data).not.toHaveProperty('qrBase64');
  });

  it('reintentar rechaza pases con código, cerrados o vencidos', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);
    for (const v of [
      { estado: 'ACTIVA', hctTempAuthId: 'p', hasta: new Date('2099-01-01') },
      { estado: 'CANCELADA', hctTempAuthId: null, hasta: new Date('2099-01-01') },
      { estado: 'PROGRAMADA', hctTempAuthId: null, hasta: new Date('2000-01-01') },
    ]) {
      prisma.visita.findFirst.mockResolvedValue({ id: 'x', desde: new Date('2000-01-01'), ...v });
      await expect(svc.reintentar('t1', 'x', ['al-1'])).rejects.toBeInstanceOf(ConflictException);
    }
    expect(hct.api.paseTemporal).not.toHaveBeenCalled();
  });

  it('cancelar es idempotente y no cancela un pase ya usado', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    const svc = new VisitasService(prisma as never, hct as never);

    prisma.visita.findFirst.mockResolvedValue({ id: 'v12', estado: 'CANCELADA', hctTempAuthId: 'p' });
    const out = await svc.cancelar('t1', 'v12');
    expect(out.estado).toBe('CANCELADA');

    prisma.visita.findFirst.mockResolvedValue({ id: 'v13', estado: 'CONSUMIDA', hctTempAuthId: 'p' });
    await expect(svc.cancelar('t1', 'v13')).rejects.toBeInstanceOf(ConflictException);

    expect(hct.api.borrarPaseTemporal).not.toHaveBeenCalled();
    expect(prisma.visita.update).not.toHaveBeenCalled();
  });
});

describe('visitas.estado', () => {
  it('un pase vivo con la hora vencida es EXPIRADA; los cerrados no cambian', () => {
    const ahora = new Date('2026-11-22T12:00:00Z');
    const antes = new Date('2026-11-22T11:00:00Z');
    const despues = new Date('2026-11-22T13:00:00Z');
    expect(estadoEfectivo({ estado: 'ACTIVA', hasta: antes }, ahora)).toBe('EXPIRADA');
    expect(estadoEfectivo({ estado: 'PROGRAMADA', hasta: antes }, ahora)).toBe('EXPIRADA');
    expect(estadoEfectivo({ estado: 'ACTIVA', hasta: despues }, ahora)).toBe('ACTIVA');
    expect(estadoEfectivo({ estado: 'CANCELADA', hasta: antes }, ahora)).toBe('CANCELADA');
    expect(estadoEfectivo({ estado: 'CONSUMIDA', hasta: antes }, ahora)).toBe('CONSUMIDA');
  });

  it('reconoce el offset local y rechaza «Z» o la fecha sin zona', () => {
    expect(tieneOffsetLocal('2026-08-20T10:00:00-06:00')).toBe(true);
    expect(tieneOffsetLocal('2026-08-20T10:00:00.000+0530')).toBe(true);
    expect(tieneOffsetLocal('2026-08-20T10:00-06:00')).toBe(true);
    expect(tieneOffsetLocal('2026-08-20T16:00:00Z')).toBe(false);
    expect(tieneOffsetLocal('2026-08-20T10:00:00')).toBe(false);
  });

  it('conOffset escribe el mismo instante en la zona pedida', () => {
    const d = new Date('2026-11-22T16:30:05Z');
    expect(conOffset(d, '-06:00')).toBe('2026-11-22T10:30:05-06:00');
    expect(conOffset(d, '+05:30')).toBe('2026-11-22T22:00:05+05:30');
    expect(new Date(conOffset(d, '-07:00')).getTime()).toBe(d.getTime());
    expect(conOffset(d)).not.toMatch(/Z$/);
  });
});
