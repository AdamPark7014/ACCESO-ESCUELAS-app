import { ForbiddenException } from '@nestjs/common';
import { JornadaController } from './jornada.controller';

/**
 * Decisión de Adam, 05-12-2026 (a): una dirección con nivel o carrera no mueve la hora de entrada de otro
 * nivel ni reclasifica marcajes de todo el plantel (revisión fría).
 */

const DIRECTOR = { id: 'u-dir', email: 'd@x.mx', rol: 'DIRECTOR' as const, tenantId: 't1' };
const ADMIN = { id: 'u-adm', email: 'a@x.mx', rol: 'ADMIN' as const, tenantId: 't1' };
const PRIMARIA = [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }];
const CARRERA = [{ papel: 'COORDINADOR_PROGRAMA', nivel: null, programaId: 'prog-isc' }];

function armar(filas: unknown[]) {
  const jornada = {
    actualizar: jest.fn().mockResolvedValue({}),
    reclasificar: jest.fn().mockResolvedValue({}),
  };
  const prisma = { asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) } };
  return { jornada, ctl: new JornadaController(jornada as never, prisma as never) };
}

describe('jornada: escrituras con el alcance de la dirección', () => {
  it('la dirección de primaria cambia la hora de primaria, no la de universidad', async () => {
    const { jornada, ctl } = armar(PRIMARIA);
    await ctl.actualizar('t1', 'PRIMARIA', { horaEntrada: '07:30' } as never, DIRECTOR);
    expect(jornada.actualizar).toHaveBeenCalled();
    await expect(ctl.actualizar('t1', 'UNIVERSIDAD', { horaEntrada: '07:30' } as never, DIRECTOR)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('la dirección de una carrera no mueve la hora de todo el nivel universitario', async () => {
    const { jornada, ctl } = armar(CARRERA);
    await expect(ctl.actualizar('t1', 'UNIVERSIDAD', { horaEntrada: '08:00' } as never, DIRECTOR)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(jornada.actualizar).not.toHaveBeenCalled();
  });

  it('reclasificar marcajes de todo el plantel solo lo hace quien ve todo el plantel', async () => {
    const dir = armar(PRIMARIA);
    await expect(dir.ctl.reclasificar('t1', { desde: '2026-09-01', hasta: '2026-09-30' } as never, DIRECTOR)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(dir.jornada.reclasificar).not.toHaveBeenCalled();
    const adm = armar(PRIMARIA);
    await adm.ctl.reclasificar('t1', { desde: '2026-09-01', hasta: '2026-09-30' } as never, ADMIN);
    expect(adm.jornada.reclasificar).toHaveBeenCalled();
  });
});
