import { PlataformaController } from '../controllers/plataforma.controller';

describe('PlataformaController (inventario local / espejo)', () => {
  it('GET sitios lee solo Postgres e incluye puertas (no llama HCT)', async () => {
    const prisma = {
      sitio: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            nombre: 'Lobby',
            puertas: [{ id: 'p1', nombre: 'Entrada', hctResourceId: 'r1' }],
          },
        ]),
      },
    };
    const hct = { api: { areas: jest.fn() }, diagnostico: jest.fn() };
    const sync = { sincronizarTenant: jest.fn() };

    const ctrl = new PlataformaController(hct as never, sync as never, prisma as never);
    const out = await ctrl.sitios();

    expect(out).toHaveLength(1);
    expect(out[0].puertas).toHaveLength(1);
    expect(prisma.sitio.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: { puertas: true },
        orderBy: { nombre: 'asc' },
      }),
    );
    expect(hct.api.areas).not.toHaveBeenCalled();
    expect(sync.sincronizarTenant).not.toHaveBeenCalled();
  });

  it('POST sincronizar delega al espejo del tenant', async () => {
    const sync = {
      sincronizarTenant: jest.fn().mockResolvedValue({ sitios: 2, puertas: 5, ms: 12 }),
    };
    const ctrl = new PlataformaController(
      { api: {} } as never,
      sync as never,
      { sitio: { findMany: jest.fn() } } as never,
    );

    const out = await ctrl.sincronizar('tenant-x');

    expect(sync.sincronizarTenant).toHaveBeenCalledWith('tenant-x');
    expect(out).toEqual({ sitios: 2, puertas: 5, ms: 12 });
  });

  it('PATCH puertas/:id actualiza sentido local sin llamar HCT', async () => {
    const prisma = {
      sitio: { findMany: jest.fn() },
      puerta: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', sentido: 'DESCONOCIDO' }),
        update: jest.fn().mockResolvedValue({ id: 'p1', sentido: 'ENTRADA' }),
      },
    };
    const hct = { api: { areas: jest.fn() }, diagnostico: jest.fn() };
    const sync = { sincronizarTenant: jest.fn() };
    const ctrl = new PlataformaController(hct as never, sync as never, prisma as never);

    const out = await ctrl.actualizarSentido('p1', { sentido: 'ENTRADA' });

    expect(out).toEqual({ id: 'p1', sentido: 'ENTRADA' });
    expect(prisma.puerta.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { sentido: 'ENTRADA' },
    });
    expect(hct.api.areas).not.toHaveBeenCalled();
  });
});
