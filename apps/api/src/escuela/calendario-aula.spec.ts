import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { AulaController } from './aula.controller';
import { DocentesService } from './docentes.service';
import { LmsService, validarEvento } from './lms.service';
import { PortalFamiliaService } from './portal-familia.service';

/**
 * El calendario deja de ser «solo alta»: corregir y quitar eventos, y marcar
 * los días sin clases desde la misma pantalla. Lo que se prueba aquí es quién
 * puede, qué se valida y que nada cruza de un colegio a otro.
 */

function prismaMock() {
  return {
    eventoCalendario: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'ev-n', ...data })),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'ev-1', ...data })),
      delete: jest.fn().mockResolvedValue({}),
    },
    diaNoLaborable: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'd-1', ...data })),
      delete: jest.fn().mockResolvedValue({}),
    },
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    docenteCurso: { findFirst: jest.fn().mockResolvedValue(null) },
  };
}

function actor(rol: UsuarioActual['rol'], id = 'u-1'): UsuarioActual {
  return { id, rol, email: 'a@b.c', nombre: 'Test', tenantId: 't1', tutorId: null } as UsuarioActual;
}

function montar() {
  const prisma = prismaMock();
  const lms = new LmsService(prisma as never);
  const ctrl = new AulaController(
    lms,
    prisma as never,
    new PortalFamiliaService(null as never, null as never, null as never),
    new DocentesService(prisma as never), {} as never,
  );
  return { prisma, lms, ctrl };
}

const INICIA = '2026-11-23T15:00:00.000Z';
const TERMINA = '2026-11-23T16:00:00.000Z';

describe('validarEvento', () => {
  it('recorta el título y acepta un horario sano', () => {
    expect(validarEvento('  Junta de padres ', new Date(INICIA), new Date(TERMINA))).toBe(
      'Junta de padres',
    );
  });

  it('rechaza un fin anterior o igual al inicio', () => {
    expect(() => validarEvento('Junta', new Date(TERMINA), new Date(INICIA))).toThrow(
      BadRequestException,
    );
    expect(() => validarEvento('Junta', new Date(INICIA), new Date(INICIA))).toThrow(
      BadRequestException,
    );
  });

  it('rechaza título vacío, fechas inválidas y eventos de meses', () => {
    expect(() => validarEvento('   ', new Date(INICIA), new Date(TERMINA))).toThrow();
    expect(() => validarEvento('Junta', new Date('nada'), new Date(TERMINA))).toThrow();
    expect(() =>
      validarEvento('Junta', new Date('2026-01-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z')),
    ).toThrow();
  });
});

describe('Calendario: corregir y quitar eventos', () => {
  it('el alta ya no guarda un evento al revés', async () => {
    const { ctrl, prisma } = montar();
    await expect(
      ctrl.crearEvento('t1', actor('DIRECTOR'), { titulo: 'Junta', inicia: TERMINA, termina: INICIA }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.eventoCalendario.create).not.toHaveBeenCalled();
  });

  it('dirección corrige el horario de un evento del plantel', async () => {
    const { ctrl, prisma } = montar();
    prisma.eventoCalendario.findFirst.mockResolvedValue({
      id: 'ev-1',
      cursoId: null,
      titulo: 'Junta',
      inicia: new Date(INICIA),
      termina: new Date(TERMINA),
    });
    await ctrl.actualizarEvento('t1', 'ev-1', actor('DIRECTOR'), {
      termina: '2026-11-23T17:30:00.000Z',
    });
    const arg = prisma.eventoCalendario.update.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'ev-1' });
    expect(arg.data.titulo).toBe('Junta');
    expect(arg.data.termina.toISOString()).toBe('2026-11-23T17:30:00.000Z');
  });

  it('una corrección que deja el fin antes del inicio no se guarda', async () => {
    const { ctrl, prisma } = montar();
    prisma.eventoCalendario.findFirst.mockResolvedValue({
      id: 'ev-1',
      cursoId: null,
      titulo: 'Junta',
      inicia: new Date(INICIA),
      termina: new Date(TERMINA),
    });
    await expect(
      ctrl.actualizarEvento('t1', 'ev-1', actor('ADMIN'), { termina: '2026-11-23T14:00:00.000Z' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.eventoCalendario.update).not.toHaveBeenCalled();
  });

  it('un DOCENTE no borra un evento del plantel', async () => {
    const { ctrl, prisma } = montar();
    prisma.eventoCalendario.findFirst.mockResolvedValue({ id: 'ev-1', cursoId: null });
    await expect(ctrl.borrarEvento('t1', 'ev-1', actor('DOCENTE'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.eventoCalendario.delete).not.toHaveBeenCalled();
  });

  it('un DOCENTE no borra el evento de una materia que no da', async () => {
    const { ctrl, prisma } = montar();
    prisma.eventoCalendario.findFirst.mockResolvedValue({ id: 'ev-1', cursoId: 'c-otro' });
    prisma.docenteCurso.findFirst.mockResolvedValue(null);
    await expect(ctrl.borrarEvento('t1', 'ev-1', actor('DOCENTE'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.eventoCalendario.delete).not.toHaveBeenCalled();
  });

  it('un DOCENTE sí borra el evento de su materia', async () => {
    const { ctrl, prisma } = montar();
    prisma.eventoCalendario.findFirst.mockResolvedValue({ id: 'ev-1', cursoId: 'c-mio' });
    prisma.docenteCurso.findFirst.mockResolvedValue({ id: 'dc-1' });
    await expect(ctrl.borrarEvento('t1', 'ev-1', actor('DOCENTE'))).resolves.toEqual({
      id: 'ev-1',
      borrado: true,
    });
    expect(prisma.eventoCalendario.delete).toHaveBeenCalledWith({ where: { id: 'ev-1' } });
  });

  it('un evento de otro colegio es inexistente', async () => {
    const { ctrl, prisma } = montar();
    await expect(ctrl.borrarEvento('t1', 'ev-x', actor('DIRECTOR'))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.eventoCalendario.findFirst.mock.calls[0][0].where).toEqual({
      id: 'ev-x',
      tenantId: 't1',
    });
  });
});

describe('Calendario: días no laborables', () => {
  it('da de alta un consejo técnico con fecha de día suelto', async () => {
    const { lms, prisma } = montar();
    const r = await lms.crearDiaNoLaborable('t1', {
      fecha: '2026-11-27',
      tipo: 'CONSEJO_TECNICO',
      motivo: '  CTE de noviembre ',
    });
    const data = prisma.diaNoLaborable.create.mock.calls[0][0].data;
    expect(data.fecha.toISOString()).toBe('2026-11-27T00:00:00.000Z');
    expect(data.motivo).toBe('CTE de noviembre');
    expect(data.nivel).toBeNull();
    expect(r.fecha).toBe('2026-11-27');
  });

  it('rechaza fecha mal escrita, tipo o nivel inventados', async () => {
    const { lms, prisma } = montar();
    await expect(
      lms.crearDiaNoLaborable('t1', { fecha: '27/11/2026', tipo: 'VACACIONES' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      lms.crearDiaNoLaborable('t1', { fecha: '2026-11-27', tipo: 'PUENTE' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      lms.crearDiaNoLaborable('t1', { fecha: '2026-11-27', tipo: 'VACACIONES', nivel: 'KINDER' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.diaNoLaborable.create).not.toHaveBeenCalled();
  });

  it('no duplica un día ya marcado para el mismo nivel', async () => {
    const { lms, prisma } = montar();
    prisma.diaNoLaborable.findFirst.mockResolvedValue({ id: 'd-ya' });
    await expect(
      lms.crearDiaNoLaborable('t1', { fecha: '2026-11-27', tipo: 'SUSPENSION' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.diaNoLaborable.create).not.toHaveBeenCalled();
  });

  it('borrar un día de otro colegio no toca nada', async () => {
    const { lms, prisma } = montar();
    await expect(lms.borrarDiaNoLaborable('t1', 'd-x')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.diaNoLaborable.delete).not.toHaveBeenCalled();
  });
});
