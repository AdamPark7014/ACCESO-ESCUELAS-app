import { ForbiddenException } from '@nestjs/common';
import { AccesosController } from './accesos.controller';

/**
 * Decisión de Adam, 05-12-2026 (a): una dirección con nivel o carrera ve solo SUS alumnos. Los eventos de
 * puerta traen la persona (nombre y foto del menor), así que también se recortan (revisión fría).
 */

const DIRECTOR = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR' as const, tenantId: 't1' };
const ADMIN = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN' as const, tenantId: 't1' };
const PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];

function armar(filasDeAlcance: unknown[]) {
  const prisma = {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filasDeAlcance) },
    eventoAcceso: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return { prisma, ctl: new AccesosController({} as never, prisma as never) };
}

describe('GET accesos/eventos con el alcance de la dirección', () => {
  it('una dirección de primaria solo recibe eventos de alumnos de primaria', async () => {
    const { prisma, ctl } = armar(PRIMARIA);
    await ctl.eventos(DIRECTOR);
    const where = prisma.eventoAcceso.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).toContain('"alumno"');
    expect(JSON.stringify(where)).toContain('"PRIMARIA"');
    expect(JSON.stringify(where)).toContain('"tenantId":"t1"');
  });

  it('administración sigue viendo todo el plantel, sin recorte', async () => {
    const { prisma, ctl } = armar(PRIMARIA);
    await ctl.eventos(ADMIN);
    const where = prisma.eventoAcceso.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).not.toContain('"alumno"');
    expect(prisma.asignacionDeAlcance.findMany).not.toHaveBeenCalled();
  });

  it('una dirección sin nivel ni carrera recibe el 403 que dice qué hacer, no una lista vacía', async () => {
    const { prisma, ctl } = armar([]);
    await expect(ctl.eventos(DIRECTOR)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.eventoAcceso.findMany).not.toHaveBeenCalled();
  });
});

describe('GET accesos/eventos y el estado del rostro (b)', () => {
  const PREFECTO = { id: 'u-pre', email: 'p@x.mx', rol: 'OPERADOR' as const, rolReal: 'PREFECTO' as const, tenantId: 't1' };

  it('prefectura recibe la persona SIN el espejo biométrico ni la llave del rostro', async () => {
    const { prisma, ctl } = armar([]);
    await ctl.eventos(PREFECTO as never);
    expect(prisma.eventoAcceso.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.eventoAcceso.findMany.mock.calls[0][0].include.persona.select).toEqual({
      id: true,
      nombre: true,
      tipo: true,
      tenantId: true,
      activo: true,
    });
  });

  it('administración conserva la persona completa', async () => {
    const { prisma, ctl } = armar([]);
    await ctl.eventos(ADMIN);
    expect(prisma.eventoAcceso.findMany.mock.calls[0][0].include.persona).toBe(true);
  });
});
