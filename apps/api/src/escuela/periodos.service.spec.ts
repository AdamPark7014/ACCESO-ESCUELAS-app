import { PeriodosService } from './periodos.service';

/**
 * Specs del servicio (no del dominio): cableado Prisma + roles + que la
 * ponderación se expone en listar. La aritmética de pesos vive en boleta.spec.
 */
describe('PeriodosService', () => {
  const admin = {
    id: 'u1',
    email: 'a@x.mx',
    rol: 'ADMIN' as const,
    tenantId: 't1',
  };

  function prismaMock(over: Record<string, unknown> = {}) {
    return {
      cicloEscolar: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c1', tenantId: 't1' }),
      },
      periodoEvaluacion: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p1',
            nombre: '1er bimestre',
            orden: 1,
            inicia: new Date('2026-08-01'),
            termina: new Date('2026-09-30'),
            peso: 0.5,
            cerradoEn: null,
            _count: { boletas: 0 },
          },
          {
            id: 'p2',
            nombre: '2o bimestre',
            orden: 2,
            inicia: new Date('2026-10-01'),
            termina: new Date('2026-11-30'),
            peso: 0.5,
            cerradoEn: null,
            _count: { boletas: 2 },
          },
        ]),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      ...over,
    };
  }

  it('listar exige un ciclo del tenant y devuelve ponderacion', async () => {
    const prisma = prismaMock();
    const svc = new PeriodosService(prisma as never);
    const out = await svc.listar('t1', 'c1');
    expect(prisma.cicloEscolar.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', tenantId: 't1' } }),
    );
    expect(out.periodos).toHaveLength(2);
    expect(out.ponderacion).toEqual(
      expect.objectContaining({
        suma: expect.any(Number),
      }),
    );
  });

  it('listar falla si el ciclo no es del tenant', async () => {
    const prisma = prismaMock({
      cicloEscolar: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    const svc = new PeriodosService(prisma as never);
    await expect(svc.listar('t1', 'ajeno')).rejects.toThrow();
  });

  it('crear exige rol de gestión', async () => {
    const prisma = prismaMock();
    const svc = new PeriodosService(prisma as never);
    const docente = { ...admin, rol: 'DOCENTE' as const };
    await expect(
      svc.crear('t1', 'c1', docente, {
        nombre: '3er',
        orden: 3,
        inicia: '2026-12-01',
        termina: '2027-01-31',
        peso: 0.33,
      }),
    ).rejects.toThrow(/dirección o administración/i);
  });
});
