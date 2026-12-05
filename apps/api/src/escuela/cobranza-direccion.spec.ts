import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { CobranzaService } from './cobranza.service';

/**
 * Decisión de Adam, 05-12-2026 (a): el resumen de cobranza de una dirección con nivel o carrera se calcula solo
 * sobre los cargos de los alumnos de su recorte: ni el total ni los pendientes cuentan a otros niveles.
 */

const actor = (parcial: Partial<UsuarioActual> & Pick<UsuarioActual, 'id' | 'rol'>): UsuarioActual => ({
  email: 'a@b.c',
  nombre: 'Test',
  tenantId: 't1',
  tutorId: null,
  ...parcial,
});

function servicio(filas: unknown[]) {
  const prisma: any = {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) },
    cargoPlataforma: {
      findMany: jest.fn().mockResolvedValue([
        { estado: 'PENDIENTE', montoCentavos: 30_000 },
        { estado: 'PAGADO', montoCentavos: 30_000 },
      ]),
    },
    cicloEscolar: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  return { svc: new CobranzaService(prisma as never), prisma };
}

describe('CobranzaService.resumen', () => {
  it('una dirección con nivel recibe el resumen solo de sus alumnos', async () => {
    const { svc, prisma } = servicio([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]);

    const r = await svc.resumen('t1', actor({ id: 'u-dir', rol: 'DIRECTOR' }));

    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      alumno: { OR: [{ nivel: { in: ['PRIMARIA'] } }] },
    });
    expect(r.total).toBe(2);
    expect(r.pesosPendientes).toBe(300);
  });

  it('sin nivel ni carrera: 403 y no toca los cargos', async () => {
    const { svc, prisma } = servicio([]);

    await expect(svc.resumen('t1', actor({ id: 'u-dir', rol: 'DIRECTOR' }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.cargoPlataforma.findMany).not.toHaveBeenCalled();
  });

  it('administración ve el plantel entero', async () => {
    const { svc, prisma } = servicio([]);

    await svc.resumen('t1', actor({ id: 'u-adm', rol: 'ADMIN' }));

    expect(prisma.cargoPlataforma.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
    expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });
});
