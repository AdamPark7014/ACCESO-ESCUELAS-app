import { AsistenciaService } from './asistencia.service';

describe('AsistenciaService.proyectarDesdeEventos', () => {
  it('crea el marcaje aunque avisarAcceso falle (fail-open)', async () => {
    const prisma = {
      eventoAcceso: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ev1',
            ocurrioEn: new Date('2026-09-03T13:00:00.000Z'),
            exitoso: true,
            persona: {
              nombre: 'Ana Pérez',
              alumno: {
                id: 'al1',
                tutores: [
                  { puedeConsentir: true, tutor: { id: 'tu1', telefono: null } },
                ],
              },
            },
          },
        ]),
      },
      asistenciaMarcaje: {
        create: jest.fn().mockResolvedValue({
          id: 'm1',
          ocurrioEn: new Date('2026-09-03T13:00:00.000Z'),
          sentido: 'DESCONOCIDO',
        }),
      },
    };
    const notificaciones = {
      avisarAcceso: jest.fn().mockRejectedValue(new Error('WhatsApp caído')),
    };
    const svc = new AsistenciaService(prisma as never, notificaciones as never);

    await expect(svc.proyectarDesdeEventos('t1')).resolves.toEqual({ creados: 1 });
    expect(prisma.asistenciaMarcaje.create).toHaveBeenCalledTimes(1);
    expect(notificaciones.avisarAcceso).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        nombreAlumno: 'Ana Pérez',
        sentido: 'DESCONOCIDO',
      }),
    );
  });
});
