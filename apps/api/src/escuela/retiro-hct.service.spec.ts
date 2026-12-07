import { RetiroHctService } from './retiro-hct.service';
import { AlumnosService } from './alumnos.service';

/** Crítica 7 (auditoría 04-12-2026): la baja y la revocación salen de Hik-Connect. */
function armar(opts: { configurado?: boolean; falla?: boolean; alumno?: Record<string, unknown> | null } = {}) {
  const alumno =
    opts.alumno === undefined
      ? { activo: false, personaId: 'p1', persona: { hctPersonId: '376748042642236416', activo: true, consintioBiometricos: false } }
      : opts.alumno;
  const prisma = {
    alumno: { findFirst: jest.fn().mockResolvedValue(alumno), findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
    persona: { update: jest.fn() },
  };
  const borrarPersona = jest.fn(() => (opts.falla ? Promise.reject(new Error('HCT caído')) : Promise.resolve({})));
  const hct = { configurado: opts.configurado ?? true, api: { borrarPersona } };
  return { prisma, borrarPersona, svc: new RetiroHctService(prisma as never, hct as never) };
}

describe('RetiroHctService', () => {
  it('la baja borra a la persona con el endpoint documentado y la apaga en local', async () => {
    const { svc, borrarPersona, prisma } = armar();
    await expect(svc.retirarPorBaja('t1', 'a1')).resolves.toBe('RETIRADO');
    expect(borrarPersona).toHaveBeenCalledWith('376748042642236416');
    expect(prisma.persona.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { activo: false, rostroEnroladoEn: null, rostroCicloId: null },
    });
  });

  it('si Hik-Connect falla, no lanza y la persona sigue activa (queda en la cola)', async () => {
    const { svc, prisma } = armar({ falla: true });
    await expect(svc.retirarPorBaja('t1', 'a1')).resolves.toBe('PENDIENTE');
    expect(prisma.persona.update).not.toHaveBeenCalled();
  });

  it('sin credenciales de Hik-Connect no llama y queda pendiente', async () => {
    const { svc, borrarPersona } = armar({ configurado: false });
    await expect(svc.retirarPorBaja('t1', 'a1')).resolves.toBe('PENDIENTE');
    expect(borrarPersona).not.toHaveBeenCalled();
  });

  it('un alumno activo no se retira', async () => {
    const { svc, borrarPersona } = armar({ alumno: { activo: true, personaId: 'p1', persona: { hctPersonId: 'x', activo: true } } });
    await expect(svc.retirarPorBaja('t1', 'a1')).resolves.toBe('NO_APLICA');
    expect(borrarPersona).not.toHaveBeenCalled();
  });

  it('la cola filtra por plantel: bajas con persona viva y rostros sin consentimiento', async () => {
    const { svc, prisma } = armar();
    prisma.alumno.findMany
      .mockResolvedValueOnce([{ id: 'a1', persona: { nombre: 'Ana' } }])
      .mockResolvedValueOnce([{ id: 'a2', persona: { nombre: 'Beto', rostroEnroladoEn: new Date('2026-09-01') } }]);
    const r = await svc.pendientes('t1');
    expect(r.total).toBe(2);
    expect(prisma.alumno.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 't1', activo: false, persona: { activo: true } });
    expect(prisma.alumno.findMany.mock.calls[1][0].where).toMatchObject({ tenantId: 't1', activo: true, persona: { consintioBiometricos: false } });
  });

  it('el rostro con consentimiento vigente no se puede marcar como quitado', async () => {
    const { svc } = armar({ alumno: { activo: true, personaId: 'p1', persona: { consintioBiometricos: true } } });
    await expect(svc.marcarResuelto('t1', 'a1', 'ROSTRO')).rejects.toThrow('vigente');
  });

  it('marcar un rostro quitado borra solo la marca de enrolamiento', async () => {
    const { svc, prisma } = armar({ alumno: { activo: true, personaId: 'p1', persona: { consintioBiometricos: false } } });
    await svc.marcarResuelto('t1', 'a1', 'ROSTRO');
    expect(prisma.persona.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { rostroEnroladoEn: null, rostroCicloId: null } });
  });
});

describe('AlumnosService.darDeBaja con Hik-Connect', () => {
  it('la baja pide el retiro y lo reporta', async () => {
    const prisma: any = {
      alumno: {
        findFirst: jest.fn().mockResolvedValue({ id: 'a1', activo: true }),
        findMany: jest.fn().mockResolvedValue([{ id: 'a1', activo: false, grupoId: 'g1' }]),
        update: jest.fn(),
      },
      curso: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', grupoId: 'g1' }]) },
      inscripcionSeccion: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'i1', alumnoId: 'a1', cursoId: 'c1', origen: 'GRUPO', estado: 'INSCRITO' }]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        createMany: jest.fn(),
      },
      cargoFamilia: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    prisma.$transaction = jest.fn(async (fn: (t: unknown) => unknown) => fn(prisma));
    const retiro = { retirarPorBaja: jest.fn().mockResolvedValue('RETIRADO') };
    const svc = new AlumnosService(prisma as never, retiro as never);
    await expect(svc.darDeBaja('t1', 'a1')).resolves.toEqual({ estado: 'DE_BAJA', alumnoId: 'a1', hikConnect: 'RETIRADO' });
    expect(retiro.retirarPorBaja).toHaveBeenCalledWith('t1', 'a1');
    // Bloque 4: la baja también cancela los cargos futuros, en la misma transacción.
    expect(prisma.cargoFamilia.updateMany).toHaveBeenCalled();
    // Bloque 3: la baja también saca al alumno de sus clases, sin borrar la historia.
    expect(prisma.inscripcionSeccion.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['i1'] } },
      data: { estado: 'BAJA', bajaEn: expect.any(Date) },
    });
    expect(prisma.inscripcionSeccion.createMany).not.toHaveBeenCalled();
  });
});
