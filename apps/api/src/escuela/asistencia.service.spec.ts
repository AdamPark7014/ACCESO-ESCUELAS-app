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

  it('delDia filtra por tutorId cuando se pide', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const svc = new AsistenciaService(
      { asistenciaMarcaje: { findMany } } as never,
      {} as never,
    );
    await svc.delDia('t1', '2026-09-03', { tutorId: 'tut-1' });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          alumno: { tutores: { some: { tutorId: 'tut-1' } } },
        }),
      }),
    );
  });
});
