import { ForbiddenException } from '@nestjs/common';
import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';
import { MarcaService } from './marca.service';

/**
 * La marca es del colegio entero: logo, color y nombre corto. Administración, rectoría y control escolar la
 * cambian; una dirección con nivel o carrera no (decisión a, 05-12-2026), y una sin asignación falla cerrado.
 */

const ADMIN = { id: 'adm', email: 'a@x.mx', rol: 'ADMIN', tenantId: 't1' } as UsuarioActual;
const RECTOR = { id: 'rec', email: 'r@x.mx', rol: 'DIRECTOR', rolReal: 'RECTOR', tenantId: 't1' } as UsuarioActual;
const DIRECTOR = { id: 'dir', email: 'd@x.mx', rol: 'DIRECTOR', tenantId: 't1' } as UsuarioActual;

function armar(alcance: unknown[] = []) {
  const prisma = {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(alcance) },
    tenant: {
      findUnique: jest.fn().mockResolvedValue({
        id: 't1',
        slug: 'colegio',
        nombre: 'Colegio',
        marcaColorPrimario: null,
        marcaLogoUrl: null,
        marcaNombreCorto: null,
      }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  return { prisma, svc: new MarcaService(prisma as never) };
}

async function error(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
}

describe('quién cambia la marca del colegio', () => {
  it('administración y rectoría sí', async () => {
    for (const quien of [ADMIN, RECTOR]) {
      const { prisma, svc } = armar();
      await svc.actualizar('t1', { marcaNombreCorto: 'Colegio' }, quien);
      expect(prisma.tenant.update).toHaveBeenCalledTimes(1);
    }
  });

  it('una dirección con nivel o carrera NO: el logo es de todo el colegio, y no se escribe nada', async () => {
    const { prisma, svc } = armar([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]);
    const e = await error(svc.actualizar('t1', { marcaNombreCorto: 'Mío' }, DIRECTOR));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });

  it('una dirección sin nivel ni carrera falla cerrado con el mensaje que dice qué hacer', async () => {
    const { prisma, svc } = armar([]);
    const e = (await error(svc.actualizar('t1', { marcaNombreCorto: 'Mío' }, DIRECTOR))) as Error;
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(e.message).toBe(MENSAJE_DIRECCION_SIN_ALCANCE);
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });
});
