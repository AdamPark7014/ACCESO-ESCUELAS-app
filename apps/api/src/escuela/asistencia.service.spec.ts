import { AsistenciaService } from './asistencia.service';

describe('AsistenciaService.proyectarDesdeEventos', () => {
  it('cuenta marcajes creados vía proyeccion', async () => {
    const prisma = {
      eventoAcceso: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ev1',
            personaId: 'p1',
            puertaId: null,
            ocurrioEn: new Date('2026-09-03T13:00:00.000Z'),
            exitoso: true,
          },
          {
            id: 'ev2',
            personaId: 'p2',
            puertaId: 'pu1',
            ocurrioEn: new Date('2026-09-03T14:00:00.000Z'),
            exitoso: true,
          },
        ]),
      },
    };
    const proyeccion = {
      proyectarEventoCreado: jest
        .fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false),
    };
    const svc = new AsistenciaService(prisma as never, proyeccion as never);

    await expect(svc.proyectarDesdeEventos('t1')).resolves.toEqual({ creados: 1 });
    expect(proyeccion.proyectarEventoCreado).toHaveBeenCalledTimes(2);
  });
});
