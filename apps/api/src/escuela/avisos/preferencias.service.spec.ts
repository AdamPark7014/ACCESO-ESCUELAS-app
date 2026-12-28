import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TIPOS_NOTIFICACION } from '@escuela/dominio';
import { PreferenciasAvisoService } from './preferencias.service';

function prismaMock(guardadas: { tipo: string; canales: string[] }[] = []) {
  return {
    tutor: { findFirst: jest.fn(async () => ({ id: 'tu1' })) },
    preferenciaDeAviso: {
      findMany: jest.fn(async () => guardadas),
      upsert: jest.fn(async () => ({})),
      deleteMany: jest.fn(async () => ({ count: 1 })),
    },
  };
}

describe('PreferenciasAvisoService', () => {
  /* El número sale del enum, no de una constante escrita a mano.
     Estaba clavado en 9 y al añadir `DIGEST_SEMANAL` la prueba se cayó sin que
     nada estuviera mal: lo que verifica —que el tutor recibe UNA preferencia
     por cada tipo, todas de omisión— seguía cumpliéndose. Una prueba que hay
     que editar cada vez que crece un catálogo enseña a editar pruebas en vez
     de a leerlas, y la próxima vez el rojo de verdad pasa por trámite. */
  it('un tutor sin nada guardado recibe las omisiones de todos los tipos', async () => {
    const prisma = prismaMock();
    const svc = new PreferenciasAvisoService(prisma as never);

    const todas = await svc.listar('t1', 'tu1');
    expect(todas).toHaveLength(TIPOS_NOTIFICACION.length);
    expect(todas.map((p) => p.tipo).sort()).toEqual([...TIPOS_NOTIFICACION].sort());
    for (const p of todas) {
      expect(p.origen).toBe('omision');
      expect(p.bajaVoluntaria).toBe(false);
    }
    expect(todas.find((p) => p.tipo === 'INASISTENCIA')?.canales).toEqual([
      'INAPP',
      'PUSH',
      'WHATSAPP',
      'CORREO',
    ]);
    expect(todas.find((p) => p.tipo === 'ENTRADA')?.canales).toEqual(['INAPP', 'PUSH', 'CORREO']);
  });

  it('distingue «no configurado» de «no quiero»', async () => {
    const prisma = prismaMock([{ tipo: 'INASISTENCIA', canales: [] }]);
    const svc = new PreferenciasAvisoService(prisma as never);

    const todas = await svc.listar('t1', 'tu1');
    const baja = todas.find((p) => p.tipo === 'INASISTENCIA');
    expect(baja).toMatchObject({ origen: 'preferencia', bajaVoluntaria: true, canales: [] });

    const intacta = todas.find((p) => p.tipo === 'BOLETA');
    expect(intacta).toMatchObject({ origen: 'omision', bajaVoluntaria: false });
  });

  it('guardar un arreglo vacío es una baja válida, no un error', async () => {
    const prisma = prismaMock();
    const svc = new PreferenciasAvisoService(prisma as never);

    const r = await svc.guardar('t1', 'tu1', 'ENTRADA', []);
    expect(r.bajaVoluntaria).toBe(true);
    expect(prisma.preferenciaDeAviso.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tutorId_tipo: { tutorId: 'tu1', tipo: 'ENTRADA' } },
        create: expect.objectContaining({ canales: [] }),
        update: { canales: [] },
      }),
    );
  });

  it('rechaza WhatsApp en un tipo sin plantilla aprobada, y lo explica', async () => {
    const prisma = prismaMock();
    const svc = new PreferenciasAvisoService(prisma as never);

    await expect(svc.guardar('t1', 'tu1', 'BOLETA', ['WHATSAPP'])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.preferenciaDeAviso.upsert).not.toHaveBeenCalled();
  });

  it('acepta WhatsApp donde sí hay plantilla y quita repetidos', async () => {
    const prisma = prismaMock();
    const svc = new PreferenciasAvisoService(prisma as never);

    const r = await svc.guardar('t1', 'tu1', 'INASISTENCIA', [
      'WHATSAPP',
      'CORREO',
      'WHATSAPP',
    ]);
    expect(r.canales).toEqual(['WHATSAPP', 'CORREO']);
    expect(r.bajaVoluntaria).toBe(false);
  });

  it('restablecer borra el renglón y devuelve a las omisiones', async () => {
    const prisma = prismaMock();
    const svc = new PreferenciasAvisoService(prisma as never);

    const r = await svc.restablecer('t1', 'tu1', 'COBRO');
    expect(prisma.preferenciaDeAviso.deleteMany).toHaveBeenCalled();
    expect(r).toMatchObject({ origen: 'omision', canales: ['INAPP', 'CORREO'] });
  });

  it('no deja tocar la preferencia de un tutor de otro plantel', async () => {
    const prisma = prismaMock();
    prisma.tutor.findFirst = jest.fn(async () => null) as never;
    const svc = new PreferenciasAvisoService(prisma as never);

    await expect(svc.listar('t1', 'ajeno')).rejects.toBeInstanceOf(NotFoundException);
  });
});
