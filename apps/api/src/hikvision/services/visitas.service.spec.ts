import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VisitasService } from './visitas.service';
import { HctError } from '@hik/client';

function prismaMock() {
  return {
    visita: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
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
});