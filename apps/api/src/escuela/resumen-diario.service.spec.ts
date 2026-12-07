import { ResumenDiarioService } from './resumen-diario.service';

/** Lunes 7 dic 2026, 19:00 en la CDMX (01:00 UTC del martes). */
const AHORA = new Date('2026-12-08T01:00:00Z');

function armar(o: {
  vinculos?: unknown[];
  marcajes?: unknown[];
  pases?: unknown[];
  tareas?: unknown[];
  calificadas?: unknown[];
  festivos?: unknown[];
  duplicado?: boolean;
}) {
  const prisma = {
    relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue(o.vinculos ?? []) },
    diaNoLaborable: { findMany: jest.fn().mockResolvedValue(o.festivos ?? []) },
    asistenciaMarcaje: { findMany: jest.fn().mockResolvedValue(o.marcajes ?? []) },
    asistenciaClase: { findMany: jest.fn().mockResolvedValue(o.pases ?? []) },
    tarea: { findMany: jest.fn().mockResolvedValue(o.tareas ?? []) },
    // Bloque 3: cada hijo está inscrito en el curso de su grupo (regla de grupo fijo).
    inscripcionSeccion: {
      findMany: jest.fn().mockResolvedValue(
        // Una fila por alumno y curso (llave única), aunque el niño tenga dos tutores.
        [
          ...new Map(
            ((o.vinculos ?? []) as { alumnoId: string; alumno: { grupoId: string } }[]).map((v) => [
              v.alumnoId,
              { alumnoId: v.alumnoId, cursoId: `c-${v.alumno.grupoId}` },
            ]),
          ).values(),
        ],
      ),
    },
    entrega: { findMany: jest.fn().mockResolvedValue(o.calificadas ?? []) },
    tenant: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const avisos = { encolar: jest.fn().mockResolvedValue({ duplicado: o.duplicado ?? false }) };
  const config = { get: jest.fn((_k: string, d?: string) => d) };
  return { svc: new ResumenDiarioService(prisma as never, config as never, avisos as never), prisma, avisos };
}

const vinculo = (tutorId: string, alumnoId: string, nombre: string, grupoId = 'g1') => ({
  tutorId,
  alumnoId,
  alumno: { grupoId, persona: { nombre } },
});
const materia = (nombre: string) => ({ nombre: `${nombre} 2A`, materia: { nombre } });

describe('ResumenDiarioService.ejecutar', () => {
  it('arma un resumen por tutor con entrada, clases, tareas de mañana y calificaciones', async () => {
    const { svc, avisos } = armar({
      vinculos: [vinculo('t1', 'a1', 'Sofía Ruiz'), vinculo('t2', 'a1', 'Sofía Ruiz')],
      marcajes: [
        { alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T13:21:00Z'), sentido: 'ENTRADA', exitoso: true },
        { alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T20:05:00Z'), sentido: 'SALIDA', exitoso: true },
      ],
      pases: [
        { alumnoId: 'a1', estado: 'PRESENTE', curso: materia('Historia') },
        { alumnoId: 'a1', estado: 'FALTA', curso: materia('Matemáticas') },
      ],
      tareas: [
        { id: 'x1', cursoId: 'c-g1', curso: { grupoId: 'g1', ...materia('Ciencias') }, entregas: [] },
        { id: 'x2', cursoId: 'c-g1', curso: { grupoId: 'g1', ...materia('Inglés') }, entregas: [{ alumnoId: 'a1' }] },
      ],
      calificadas: [{ alumnoId: 'a1', calificacion: 9, tarea: { puntos: 10, curso: materia('Historia') } }],
    });
    const r = await svc.ejecutar('ten', AHORA);
    expect(r).toMatchObject({ fecha: '2026-12-07', tutores: 2, encolados: 2, omitidos: 0, sinClasesHoy: false });
    const aviso = avisos.encolar.mock.calls[0][0];
    expect(aviso).toMatchObject({ tutorId: 't1', tipo: 'RESUMEN_DIARIO', claveUnica: 'resumen:t1:2026-12-07', alumnoId: 'a1' });
    expect(aviso.titulo).toBe('El día de Sofía');
    expect(aviso.cuerpo).toBe(
      'Sofía: entró 07:21, salió 14:05; asistió a 1 de 2 clases (falta en Matemáticas); mañana entrega 1 tarea (Ciencias); nueva calificación: Historia 9 de 10.',
    );
  });

  it('día sin un solo paso ni pase de lista en el plantel: no manda nada', async () => {
    const { svc, avisos } = armar({ vinculos: [vinculo('t1', 'a1', 'Sofía')], tareas: [] });
    const r = await svc.ejecutar('ten', AHORA);
    expect(r.sinClasesHoy).toBe(true);
    expect(avisos.encolar).not.toHaveBeenCalled();
  });

  it('el viernes las tareas son «para el lunes», saltando el fin de semana', async () => {
    const viernes = new Date('2026-12-12T01:00:00Z'); // vie 11 dic, 19:00 CDMX
    const { svc, prisma, avisos } = armar({
      vinculos: [vinculo('t1', 'a1', 'Sofía')],
      marcajes: [{ alumnoId: 'a1', ocurrioEn: new Date('2026-12-11T13:21:00Z'), sentido: 'ENTRADA', exitoso: true }],
      tareas: [{ id: 'x1', cursoId: 'c-g1', curso: { grupoId: 'g1', ...materia('Ciencias') }, entregas: [] }],
    });
    await svc.ejecutar('ten', viernes);
    const ventana = prisma.tarea.findMany.mock.calls[0][0].where.venceEn;
    expect(ventana.gte.toISOString()).toBe('2026-12-14T06:00:00.000Z');
    expect(avisos.encolar.mock.calls[0][0].cuerpo).toContain('el lunes entrega 1 tarea (Ciencias)');
  });

  it('solo cuenta calificaciones publicadas (no en borrador)', async () => {
    const { svc, prisma } = armar({ vinculos: [vinculo('t1', 'a1', 'Sofía')] });
    await svc.ejecutar('ten', AHORA);
    expect(prisma.entrega.findMany.mock.calls[0][0].where.tarea).toMatchObject({ notasEnBorrador: false });
  });

  it('sin vínculos no consulta nada más', async () => {
    const { svc, prisma } = armar({});
    await svc.ejecutar('ten', AHORA);
    expect(prisma.asistenciaMarcaje.findMany).not.toHaveBeenCalled();
  });

  it('apagado por omisión: el cron no toca la base', async () => {
    const { svc, prisma } = armar({});
    await svc.trabajoProgramado();
    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
  });
});
