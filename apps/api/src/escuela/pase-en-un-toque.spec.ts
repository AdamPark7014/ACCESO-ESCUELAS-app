import { HorarioService } from './horario.service';
import { hoyEnZona } from './dominio/zona-escolar';

/**
 * Tanda 1 (07-12-2026): el pase de hoy trae lo que dijo la puerta para ofrecer «Todos presentes menos…».
 * Solo sugiere: guardar sigue siendo del maestro.
 */
function armar(marcajes: unknown[]) {
  const prisma = {
    curso: { findFirst: jest.fn().mockResolvedValue({ id: 'c1', nombre: 'Mate 2A', grupoId: 'g1', materia: { nombre: 'Matemáticas' } }) },
    alumno: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'a1', persona: { nombre: 'Ana' } },
        { id: 'a2', persona: { nombre: 'Beto' } },
        { id: 'a3', persona: { nombre: 'Caro' } },
      ]),
    },
    asistenciaClase: { findMany: jest.fn().mockResolvedValue([]) },
    bloqueHorario: { count: jest.fn().mockResolvedValue(1) },
    asistenciaMarcaje: { findMany: jest.fn().mockResolvedValue(marcajes) },
  };
  const docentes = { puedeConCurso: jest.fn().mockResolvedValue(true) };
  return { svc: new HorarioService(prisma as never, docentes as never, {} as never), prisma };
}
const DOCENTE = { id: 'u1', email: 'd@x.mx', rol: 'DOCENTE' as const, tenantId: 't1' };
const haceUnaHora = () => new Date(Date.now() - 3_600_000);

describe('pase en un toque', () => {
  it('hoy: quien entró sale sugerido presente, quien no pasó la puerta sugerido falta', async () => {
    const { svc } = armar([
      { alumnoId: 'a1', ocurrioEn: haceUnaHora(), sentido: 'ENTRADA', exitoso: true },
      { alumnoId: 'a3', ocurrioEn: haceUnaHora(), sentido: 'SALIDA', exitoso: true },
    ]);
    const r = await svc.pase('t1', 'c1', hoyEnZona(), DOCENTE);
    expect(r.conPuerta).toBe(true);
    const por = Object.fromEntries(r.alumnos.map((a) => [a.id, a]));
    expect(por.a1).toMatchObject({ puerta: 'DENTRO', sugerido: 'PRESENTE', estado: null });
    expect(por.a2).toMatchObject({ puerta: 'SIN_ENTRADA', sugerido: 'FALTA' });
    // Salió: no se sugiere nada, decide el maestro.
    expect(por.a3).toMatchObject({ puerta: 'SALIO', sugerido: null });
    // La hora de salida va para que la pantalla diga «salió 9:40 · decide tú».
    expect(por.a3!.horaSalida).toMatch(/^\d{2}:\d{2}$/);
    expect(por.a1).toMatchObject({ horaSalida: null });
    expect(por.a1!.horaEntrada).toMatch(/^\d{2}:\d{2}$/);
  });

  it('nadie del grupo pasó la puerta (sin torniquete o lector caído): no sugiere faltas', async () => {
    const { svc } = armar([]);
    const r = await svc.pase('t1', 'c1', hoyEnZona(), DOCENTE);
    expect(r.conPuerta).toBe(false);
    expect(r.alumnos.every((a) => a.sugerido === null && a.puerta === null)).toBe(true);
  });

  it('otro día: no consulta la puerta', async () => {
    const { svc, prisma } = armar([]);
    const r = await svc.pase('t1', 'c1', '2026-01-05', DOCENTE);
    expect(r.conPuerta).toBe(false);
    expect(prisma.asistenciaMarcaje.findMany).not.toHaveBeenCalled();
  });
});
