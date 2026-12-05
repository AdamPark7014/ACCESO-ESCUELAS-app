import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MENSAJE_DIRECCION_SIN_ALCANCE, MENSAJE_DINERO_SOLO_DE_ADMINISTRACION } from '@escuela/dominio';
import { LecturaRecortada } from '../decoradores/lectura-recortada.decorator';
import { PlantelEnteroGuard } from './plantel-entero.guard';

/**
 * Decisión de Adam, 05-12-2026 (a): cada dirección ve solo su nivel o carrera, y en Cobranza solo los adeudos de
 * su recorte, en lectura. La guardia niega a esa dirección toda ruta de dinero salvo las marcadas
 * `@LecturaRecortada()`; rectoría, administración, caja y las familias pasan siempre.
 */

class Controlador {
  @LecturaRecortada()
  leer() {
    return 'recortada por el servicio';
  }

  escribir() {
    return 'cobrar, condonar, emitir…';
  }
}

const FILAS_PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];

function ctx(
  usuario: Record<string, unknown> | undefined,
  handler: () => unknown = Controlador.prototype.escribir,
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ usuario, params: { tenantId: 't1' } }) }),
    getHandler: () => handler,
    getClass: () => Controlador,
  } as never;
}

function guard(filas: unknown[]) {
  const findMany = jest.fn().mockResolvedValue(filas);
  return { guard: new PlantelEnteroGuard({ asignacionDeAlcance: { findMany } } as never, new Reflector()), findMany };
}

const DIRECCION = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR', tenantId: 't1' };

describe('PlantelEnteroGuard', () => {
  it('una dirección con nivel o carrera no cobra, condona ni emite: 403 que dice qué sí ve', async () => {
    const { guard: g } = guard(FILAS_PRIMARIA);
    const e = await g.canActivate(ctx(DIRECCION)).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toBe(MENSAJE_DINERO_SOLO_DE_ADMINISTRACION);
    expect((e as Error).message).toMatch(/adeudos de su nivel o carrera/i);
  });

  it('en la ruta marcada de lectura recortada entra: el servicio recorta lo que lee', async () => {
    const { guard: g } = guard(FILAS_PRIMARIA);
    await expect(g.canActivate(ctx(DIRECCION, Controlador.prototype.leer))).resolves.toBe(true);
  });

  it('por omisión la ruta de dinero está cerrada: una ruta nueva sin marca no se abre sola', async () => {
    const { guard: g } = guard(FILAS_PRIMARIA);
    const e = await g.canActivate(ctx(DIRECCION, () => 'ruta nueva')).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
  });

  it('sin nivel ni carrera ni siquiera la lectura marcada entra: el 403 dice a quién pedirlo', async () => {
    const { guard: g } = guard([]);
    const e = await g.canActivate(ctx(DIRECCION, Controlador.prototype.leer)).catch((x) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e as Error).message).toContain(MENSAJE_DIRECCION_SIN_ALCANCE);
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
