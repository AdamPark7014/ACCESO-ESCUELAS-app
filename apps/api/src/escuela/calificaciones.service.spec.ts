import { ForbiddenException } from '@nestjs/common';
import { CalificacionesService } from './calificaciones.service';

describe('CalificacionesService (tutor)', () => {
  function armarServicio(prisma: Record<string, any>) {
    return new CalificacionesService(prisma as any);
  }

  const tutor: any = {
    id: 'u-tutor',
    email: 'tutor@x.com',
    rol: 'TUTOR',
    tenantId: 't1',
  };

  it('oculta boletas no publicadas al listar como TUTOR', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 'b-pub', publicada: true, periodo: 'P1' },
    ]);
    const svc = armarServicio({
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ tutorId: 'tut1' }),
      },
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
      },
      boleta: { findMany },
    });

    const lista = await svc.listarBoletas('t1', tutor);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          publicada: true,
          alumnoId: { in: ['a1'] },
        }),
      }),
    );
    expect(lista.every((b: any) => b.publicada)).toBe(true);
  });

  it('niega boleta de un alumno que no es hijo del tutor', async () => {
    const svc = armarServicio({
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ tutorId: 'tut1' }),
      },
      relacionTutorAlumno: {
        findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]),
      },
      boleta: { findMany: jest.fn() },
    });

    await expect(svc.listarBoletas('t1', tutor, 'a-ajeno')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('publicarBoleta arma snapshot con cursoNombre y valor', async () => {
    const admin: any = {
      id: 'u-admin',
      email: 'a@x.com',
      rol: 'DIRECTOR',
      tenantId: 't1',
    };
    const upsert = jest.fn().mockImplementation(async ({ create }) => ({
      id: 'b1',
      ...create,
    }));
    const svc = armarServicio({
      cicloEscolar: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ciclo1' }),
      },
      alumno: {
        findMany: jest.fn().mockResolvedValue([{ id: 'a1' }]),
      },
      calificacion: {
        findMany: jest.fn().mockResolvedValue([
          {
            cursoId: 'c1',
            valor: 9,
            comentario: '',
            curso: { nombre: 'Historia' },
          },
        ]),
      },
      boleta: { upsert },
    });

    const r = await svc.publicarBoleta('t1', 'ciclo1', 'P1', admin);

    expect(r.total).toBe(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          publicada: true,
          snapshot: [
            expect.objectContaining({
              cursoNombre: 'Historia',
              valor: 9,
            }),
          ],
        }),
      }),
    );
  });
});
