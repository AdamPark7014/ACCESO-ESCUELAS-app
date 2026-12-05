import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificacionesService } from './notificaciones.service';

/**
 * A-01, mitad del alumno: `Notificacion.tutorId` ya no es obligatorio; una fila va a un tutor O a un
 * alumno (`alumnoDestinoId`). El servicio lo exige antes que la base (CHECK `Notificacion_un_destinatario`),
 * y «Mis avisos» del alumno solo lee lo suyo: nunca lo de su familia ni lo de un compañero.
 */

type Fila = Record<string, any>;

function prismaMock() {
  const filas: Fila[] = [];
  let n = 0;
  return {
    _filas: filas,
    notificacion: {
      create: jest.fn(async ({ data }: { data: Fila }) => {
        if (data.claveUnica && filas.some((f) => f.tenantId === data.tenantId && f.claveUnica === data.claveUnica)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const fila = { id: `n${++n}`, creadoEn: new Date(2026, 11, 5, 10, n), leidaEn: null, ...data };
        filas.push(fila);
        return fila;
      }),
      findMany: jest.fn(async ({ where }: { where: Fila }) =>
        filas
          .filter((f) => f.tenantId === where.tenantId)
          .filter((f) => (where.alumnoDestinoId ? f.alumnoDestinoId === where.alumnoDestinoId : true))
          .filter((f) => (where.tutorId ? f.tutorId === where.tutorId : true))
          .filter((f) => !where.estado?.not || f.estado !== where.estado.not)
          .sort((a, b) => b.creadoEn.getTime() - a.creadoEn.getTime()),
      ),
      findFirst: jest.fn(async ({ where }: { where: Fila }) =>
        filas.find(
          (f) =>
            (!where.id || f.id === where.id) &&
            (!where.tenantId || f.tenantId === where.tenantId) &&
            (!where.alumnoDestinoId || f.alumnoDestinoId === where.alumnoDestinoId) &&
            (!where.claveUnica || f.claveUnica === where.claveUnica),
        ) ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Fila }) => {
        const f = filas.find((x) => x.id === where.id)!;
        Object.assign(f, data);
        return f;
      }),
    },
    tarea: { findMany: jest.fn(async () => [{ id: 'ta-1', cursoId: 'c-1' }]) },
    comentarioPrivado: { findMany: jest.fn(async () => []) },
    entrega: { findMany: jest.fn(async () => [{ id: 'en-1', alumnoId: 'al-1', tareaId: 'ta-1', tarea: { cursoId: 'c-1' } }]) },
    boleta: { findMany: jest.fn(async () => [{ id: 'bo-1', alumnoId: 'al-1' }]) },
  };
}

const base = { tipo: 'TAREA' as const, titulo: 'Tarea nueva', cuerpo: 'Tienes una tarea nueva.' };

describe('NotificacionesService — avisos para un alumno', () => {
  it('encola una fila con alumnoDestinoId y sin tutorId', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);

    const { aviso, duplicado } = await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-1', alumnoId: 'al-1', claveUnica: 'tarea:ta-1:alumno-al-1' });

    expect(duplicado).toBe(false);
    expect(aviso).toMatchObject({ alumnoDestinoId: 'al-1', tutorId: null, estado: 'PENDIENTE', alumnoId: 'al-1' });
  });

  it('a un tutor sigue yendo como siempre, con alumnoDestinoId nulo', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const { aviso } = await svc.encolar({ ...base, tenantId: 't1', tutorId: 'tu-1' });
    expect(aviso).toMatchObject({ tutorId: 'tu-1', alumnoDestinoId: null });
  });

  it('un aviso sin destinatario, o con los dos, es un 400 antes de tocar la base', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);

    await expect(svc.encolar({ ...base, tenantId: 't1' } as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.encolar({ ...base, tenantId: 't1', tutorId: 'tu-1', alumnoDestinoId: 'al-1' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.notificacion.create).not.toHaveBeenCalled();
  });

  it('la misma llave no duplica el aviso del alumno', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const p = { ...base, tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'tarea:ta-1:alumno-al-1' };
    await svc.encolar(p);
    const otra = await svc.encolar(p);
    expect(otra.duplicado).toBe(true);
    expect(prisma._filas).toHaveLength(1);
  });

  it('«Mis avisos» del alumno trae solo lo suyo: ni lo de su familia ni lo de un compañero', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'tarea:ta-1:alumno-al-1' });
    await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-2', claveUnica: 'tarea:ta-1:alumno-al-2' });
    await svc.encolar({ ...base, tenantId: 't1', tutorId: 'tu-1', alumnoId: 'al-1', claveUnica: 'tarea:ta-1:tu-1' });

    const mios = await svc.listarDeAlumno('t1', 'al-1');

    expect(mios).toHaveLength(1);
    expect(mios[0]).toMatchObject({ alumnoDestinoId: 'al-1', tutorId: null });
  });

  it('cada aviso lleva su destino: la tarea, la calificación o la boleta exactas', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'tarea:ta-1:alumno-al-1' });
    await svc.encolar({ ...base, tipo: 'CALIFICACION', tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'calificacion:en-1:1796490000000:alumno-al-1' });
    await svc.encolar({ ...base, tipo: 'BOLETA', tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'boleta:bo-1:alumno-al-1' });

    const mios = await svc.listarDeAlumno('t1', 'al-1');
    const destinos = mios.map((m) => m.destino);

    expect(destinos).toEqual(
      expect.arrayContaining([
        { tipo: 'TAREA', cursoId: 'c-1', tareaId: 'ta-1', mensaje: false },
        { tipo: 'CALIFICACION', alumnoId: 'al-1', cursoId: 'c-1', tareaId: 'ta-1' },
        { tipo: 'BOLETA', boletaId: 'bo-1', alumnoId: 'al-1' },
      ]),
    );
  });

  it('marcar leído: el propio sí; el de otro alumno o el de un tutor es un 404', async () => {
    const prisma = prismaMock();
    const svc = new NotificacionesService(prisma as never);
    const { aviso: mio } = await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-1', claveUnica: 'a' });
    const { aviso: ajeno } = await svc.encolar({ ...base, tenantId: 't1', alumnoDestinoId: 'al-2', claveUnica: 'b' });
    const { aviso: familia } = await svc.encolar({ ...base, tenantId: 't1', tutorId: 'tu-1', claveUnica: 'c' });

    const leido = await svc.marcarLeidaDeAlumno('t1', 'al-1', mio.id);
    expect(leido.leidaEn).toBeInstanceOf(Date);

    await expect(svc.marcarLeidaDeAlumno('t1', 'al-1', ajeno.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.marcarLeidaDeAlumno('t1', 'al-1', familia.id)).rejects.toBeInstanceOf(NotFoundException);
    // Y de otro plantel tampoco.
    await expect(svc.marcarLeidaDeAlumno('t2', 'al-1', mio.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});
