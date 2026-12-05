import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import { PlantelEnteroGuard } from './plantel-entero.guard';

/**
 * Decisión de Adam, 05-12-2026 (a): cada dirección ve solo su nivel o carrera. La cobranza, las colegiaturas y los
 * pagos todavía no se recortan por nivel, así que una dirección con nivel o carrera no entra; rectoría,
 * administración, caja y las familias sí.
 */

const FILAS_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];

function ctx(usuario: Record<string, unknown> | undefined): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ usuario, params: { tenantId: 't1' } }) }),
  } as never;
}

function guard(filas: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(filas);
  return { guard: new PlantelEnteroGuard({ asignacionDeAlcance: { findMany } } as never), findMany };
}

const DIRECCION = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR', tenantId: 't1' };

describe('PlantelEnteroGuard', () => {
  it('una dirección con nivel o carrera no entra a la cobranza (403)', async () => {
    const { guard: g } = guard(FILAS_PRIMARIA);
    const e = await g.canActivate(ctx(DIRECCION)).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toMatch(/todo el plantel/i);
  });

  it('una dirección sin nivel ni carrera: el 403 dice a quién pedirlo', async () => {
    const { guard: g } = guard([]);
    const e = await g.canActivate(ctx(DIRECCION)).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toContain(MENSAJE_DIRECCION_SIN_ALCANCE);
  });

  it('rectoría, administración, caja (como dirección) y la familia pasan, sin tocar la base', async () => {
    for (const usuario of [
      { ...DIRECCION, rolReal: 'RECTOR' },
      { ...DIRECCION, rolReal: 'CAJA' },
      { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN', tenantId: 't1' },
      { id: 'u-tut', email: 't@x.mx', rol: 'TUTOR', tenantId: 't1', tutorId: 'tu1' },
    ]) {
      const { guard: g, findMany } = guard(FILAS_PRIMARIA);
      await expect(g.canActivate(ctx(usuario))).resolves.toBe(true);
      expect(findMany).not.toHaveBeenCalled();
    }
  });

  it('una ruta pública (sin usuario) no se toca', async () => {
    const { guard: g } = guard(FILAS_PRIMARIA);
    await expect(g.canActivate(ctx(undefined))).resolves.toBe(true);
  });
});
