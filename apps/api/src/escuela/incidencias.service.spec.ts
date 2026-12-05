import { ForbiddenException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { IncidenciasService } from './incidencias.service';

/**
 * Decisión de Adam, 05-12-2026 (c): orientación abre y sigue sus propios casos
 * (incidencias y seguimientos) y no cierra los de disciplina.
 */

const ORIENTADOR = { id: 'ori1', email: 'o@x.mx', rol: 'DIRECTOR', rolReal: 'ORIENTADOR', tenantId: 't1' } as UsuarioActual;
const PREFECTO = { id: 'pre1', email: 'p@x.mx', rol: 'DIRECTOR', rolReal: 'PREFECTO', tenantId: 't1' } as UsuarioActual;

function caso(over: Record<string, unknown> = {}) {
  return {
    id: 'i1',
    tenantId: 't1',
    alumnoId: 'al-1',
    tipo: 'ACADEMICA',
    gravedad: 'LEVE',
    ocurrioEn: new Date('2026-12-04T10:00:00Z'),
    lugar: '',
    descripcion: 'Bajó mucho su rendimiento este mes.',
    medidas: '',
    estado: 'ABIERTA',
    reportadaPorId: 'ori1',
    cerradaPorId: null,
    cierre: '',
    creadaEn: new Date('2026-12-04T10:00:00Z'),
    avisadaEn: null,
    enteradoEn: null,
    cerradaEn: null,
    alumno: { id: 'al-1', nivel: 'SECUNDARIA', persona: { nombre: 'Ana' }, grupo: { id: 'g1', nombre: '1A', programaId: null } },
    reportadaPor: { id: 'ori1', nombre: 'Psic. Daniela' },
    cerradaPor: null,
    seguimientos: [],
    ...over,
  };
}

function armar(incidencia = caso()) {
  const prisma = {
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
    incidencia: {
      findFirst: jest.fn().mockResolvedValue(incidencia),
      findMany: jest.fn().mockResolvedValue([incidencia]),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve(caso({ ...data, id: 'nueva' }))),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    alumno: { findFirst: jest.fn().mockResolvedValue({ id: 'al-1', grupoId: 'g1', nivel: 'SECUNDARIA', grupo: { programaId: null } }) },
    seguimientoIncidencia: { create: jest.fn().mockResolvedValue({}) },
    relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const svc = new IncidenciasService(prisma as never, {} as never, {} as never, { encolar: jest.fn() } as never);
  return { prisma, svc };
}

const REPORTE = {
  alumnoId: 'al-1',
  tipo: 'academica',
  gravedad: 'leve',
  ocurrioEn: new Date().toISOString(),
  descripcion: 'Bajó mucho su rendimiento este mes.',
};

describe('IncidenciasService: orientación abre y sigue lo suyo (c)', () => {
  it('orientación puede abrir un caso, y queda a su nombre', async () => {
    const { svc, prisma } = armar();
    await svc.crear('t1', ORIENTADOR, REPORTE);
    expect(prisma.incidencia.create.mock.calls[0][0].data).toMatchObject({ reportadaPorId: 'ori1', tipo: 'ACADEMICA' });
  });

  it('orientación da seguimiento a un caso suyo', async () => {
    const { svc, prisma } = armar();
    await svc.seguimiento('t1', 'i1', ORIENTADOR, 'Hablé con su mamá y quedamos en revisar en dos semanas.');
    expect(prisma.seguimientoIncidencia.create).toHaveBeenCalled();
  });

  it('orientación NO da seguimiento a un caso de otro', async () => {
    const { svc, prisma } = armar(caso({ reportadaPorId: 'pre1', tipo: 'CONDUCTA' }));
    await expect(svc.seguimiento('t1', 'i1', ORIENTADOR, 'nota')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.seguimientoIncidencia.create).not.toHaveBeenCalled();
  });

  it('orientación cierra un caso suyo de orientación', async () => {
    const { svc, prisma } = armar(caso({ tipo: 'SALUD' }));
    await svc.cerrar('t1', 'i1', ORIENTADOR, 'Se atendió con la familia y el alumno ya está bien.');
    expect(prisma.incidencia.updateMany.mock.calls[0][0].data).toMatchObject({ estado: 'CERRADA', cerradaPorId: 'ori1' });
  });

  it('orientación NO cierra un caso de disciplina, ni siquiera uno que ella abrió', async () => {
    for (const tipo of ['CONDUCTA', 'ACOSO', 'DANO_MATERIAL']) {
      const { svc, prisma } = armar(caso({ tipo }));
      await expect(svc.cerrar('t1', 'i1', ORIENTADOR, 'Lo resolví yo con el alumno.')).rejects.toThrow(/disciplina/i);
      expect(prisma.incidencia.updateMany).not.toHaveBeenCalled();
    }
  });

  it('orientación NO cierra un caso de orientación que abrió otra persona', async () => {
    const { svc, prisma } = armar(caso({ tipo: 'SALUD', reportadaPorId: 'pre1' }));
    await expect(svc.cerrar('t1', 'i1', ORIENTADOR, 'Lo cierro yo, gracias.')).rejects.toThrow(/que ella misma abrió/i);
    expect(prisma.incidencia.updateMany).not.toHaveBeenCalled();
  });

  it('orientación NO avisa a la familia', async () => {
    const { svc, prisma } = armar();
    await expect(svc.avisar('t1', 'i1', ORIENTADOR)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.incidencia.updateMany).not.toHaveBeenCalled();
  });

  it('orientación ve todas las incidencias, y cada una dice qué puede hacer con ella', async () => {
    const { svc } = armar(caso({ reportadaPorId: 'pre1', tipo: 'CONDUCTA' }));
    const lista = await svc.listar('t1', ORIENTADOR, {});
    expect(lista).toHaveLength(1);
    expect(lista[0]!.puede).toEqual({ seguimiento: false, cerrar: false, avisar: false, enterado: false });
  });

  it('prefectura cierra y avisa un caso de disciplina, como siempre', async () => {
    const { svc, prisma } = armar(caso({ tipo: 'CONDUCTA', reportadaPorId: 'doc1' }));
    await svc.cerrar('t1', 'i1', PREFECTO, 'Se habló con el alumno y su familia.');
    expect(prisma.incidencia.updateMany.mock.calls[0][0].data).toMatchObject({ estado: 'CERRADA', cerradaPorId: 'pre1' });
  });
});
