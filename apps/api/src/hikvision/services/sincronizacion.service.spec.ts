import { SincronizacionService } from './sincronizacion.service';

function prismaMock() {
  return {
    tenant: { findMany: jest.fn() },
    sitio: { upsert: jest.fn() },
    puerta: { upsert: jest.fn() },
  };
}

function hctMock(overrides: { configurado?: boolean; api?: Record<string, jest.Mock> } = {}) {
  return {
    configurado: overrides.configurado ?? true,
    api: {
      areas: jest.fn(),
      puertasDeArea: jest.fn(),
      ...(overrides.api ?? {}),
    },
  };
}

describe('SincronizacionService', () => {
  it('espeja áreas y puertas de una página de HCT', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    hct.api.areas.mockResolvedValue({
      list: [{ areaId: 'a1', areaName: 'Lobby' }],
      total: 1,
    });
    hct.api.puertasDeArea.mockResolvedValue({
      list: [{ resourceId: 'p1', doorName: 'Entrada', deviceSerial: 'SN1' }],
    });
    prisma.sitio.upsert.mockResolvedValue({ id: 'sitio-1' });
    prisma.puerta.upsert.mockResolvedValue({});

    const svc = new SincronizacionService(prisma as never, hct as never);
    const out = await svc.sincronizarTenant('tenant-1');

    expect(out.sitios).toBe(1);
    expect(out.puertas).toBe(1);
    expect(prisma.sitio.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId_hctAreaId: { tenantId: 'tenant-1', hctAreaId: 'a1' } },
        create: expect.objectContaining({ nombre: 'Lobby' }),
      }),
    );
    expect(prisma.puerta.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sitioId_hctResourceId: { sitioId: 'sitio-1', hctResourceId: 'p1' } },
        create: expect.objectContaining({
          nombre: 'Entrada',
          deviceSerial: 'SN1',
          sentido: 'DESCONOCIDO',
        }),
        update: expect.not.objectContaining({ sentido: expect.anything() }),
      }),
    );
    const upsertArg = prisma.puerta.upsert.mock.calls[0][0];
    expect(upsertArg.update).not.toHaveProperty('sentido');
  });

  it('no llama a HCT en el cron si la cuenta no está configurada', async () => {
    const prisma = prismaMock();
    const hct = hctMock({ configurado: false });
    const svc = new SincronizacionService(prisma as never, hct as never);

    await svc.sincronizarPeriodicamente();

    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
    expect(hct.api.areas).not.toHaveBeenCalled();
  });

  it('propaga el error de HCT al sincronizar un tenant (caller decide)', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    hct.api.areas.mockRejectedValue(new Error('OPEN999 cuota'));

    const svc = new SincronizacionService(prisma as never, hct as never);
    await expect(svc.sincronizarTenant('t1')).rejects.toThrow(/OPEN999/);
  });

  it('pagina áreas hasta cubrir total y suma puertas por área', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    // El corte es pagina*100 >= total; hace falta total > 100 para segunda página.
    hct.api.areas
      .mockResolvedValueOnce({
        list: [{ areaId: 'a1', areaName: 'A' }],
        total: 101,
      })
      .mockResolvedValueOnce({
        list: [{ areaId: 'a2', areaName: 'B' }],
        total: 101,
      });
    hct.api.puertasDeArea
      .mockResolvedValueOnce({ list: [{ resourceId: 'p1', doorName: 'D1' }] })
      .mockResolvedValueOnce({
        list: [
          { resourceId: 'p2', doorName: 'D2' },
          { resourceId: 'p3', doorName: 'D3' },
        ],
      });
    prisma.sitio.upsert
      .mockResolvedValueOnce({ id: 's1' })
      .mockResolvedValueOnce({ id: 's2' });
    prisma.puerta.upsert.mockResolvedValue({});

    const svc = new SincronizacionService(prisma as never, hct as never);
    const out = await svc.sincronizarTenant('t1');

    expect(hct.api.areas).toHaveBeenCalledTimes(2);
    expect(out.sitios).toBe(2);
    expect(out.puertas).toBe(3);
  });

  it('lista vacía de áreas corta sin tocar puertas', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    hct.api.areas.mockResolvedValue({ list: [], total: 0 });

    const svc = new SincronizacionService(prisma as never, hct as never);
    const out = await svc.sincronizarTenant('t1');

    expect(out.sitios).toBe(0);
    expect(out.puertas).toBe(0);
    expect(hct.api.puertasDeArea).not.toHaveBeenCalled();
    expect(prisma.sitio.upsert).not.toHaveBeenCalled();
  });

  it('cron sigue con el siguiente tenant si uno falla', async () => {
    const prisma = prismaMock();
    const hct = hctMock();
    prisma.tenant.findMany.mockResolvedValue([
      { id: 't-malo', slug: 'malo', activo: true },
      { id: 't-bien', slug: 'bien', activo: true },
    ]);
    hct.api.areas
      .mockRejectedValueOnce(new Error('cuota'))
      .mockResolvedValueOnce({ list: [], total: 0 });

    const svc = new SincronizacionService(prisma as never, hct as never);
    await svc.sincronizarPeriodicamente();

    expect(hct.api.areas).toHaveBeenCalledTimes(2);
  });
});