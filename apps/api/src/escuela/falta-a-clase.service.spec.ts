import { Prisma } from '@prisma/client';
import { FaltaAClaseService } from './falta-a-clase.service';

/** Lunes 7 dic 2026, 11:00 en la CDMX (17:00 UTC). */
const AHORA = new Date('2026-12-07T17:00:00Z');

function armar(opts: {
  faltas?: unknown[];
  marcajes?: unknown[];
  vinculos?: unknown[];
  alertaFalla?: unknown;
  duplicado?: boolean;
}) {
  const prisma = {
    asistenciaClase: { findMany: jest.fn().mockResolvedValue(opts.faltas ?? []) },
    asistenciaMarcaje: { findMany: jest.fn().mockResolvedValue(opts.marcajes ?? []) },
    relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue(opts.vinculos ?? []) },
    alertaAcceso: {
      create: opts.alertaFalla ? jest.fn().mockRejectedValue(opts.alertaFalla) : jest.fn().mockResolvedValue({}),
    },
    tenant: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const avisos = { encolar: jest.fn().mockResolvedValue({ duplicado: opts.duplicado ?? false }) };
  const config = { get: jest.fn((_k: string, d?: string) => d) };
  const svc = new FaltaAClaseService(prisma as never, config as never, avisos as never);
  return { svc, prisma, avisos, config };
}

const falta = (x: Record<string, unknown> = {}) => ({
  alumnoId: 'a1',
  cursoId: 'c1',
  actualizadaEn: new Date('2026-12-07T16:30:00Z'),
  curso: { nombre: 'Mate 2A', materia: { nombre: 'Matemáticas' } },
  alumno: { personaId: 'p1', activo: true, persona: { nombre: 'Sofía Ruiz Pérez' } },
  ...x,
});

describe('FaltaAClaseService.ejecutar', () => {
  it('entró y no ha salido: alerta a prefectura y aviso a cada tutor', async () => {
    const { svc, prisma, avisos } = armar({
      faltas: [falta()],
      marcajes: [{ alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T13:21:00Z'), sentido: 'ENTRADA', exitoso: true }],
      vinculos: [
        { alumnoId: 'a1', tutorId: 't1' },
        { alumnoId: 'a1', tutorId: 't2' },
      ],
    });
    const r = await svc.ejecutar('ten', AHORA);
    expect(r).toMatchObject({ fecha: '2026-12-07', revisadas: 1, dentroDelPlantel: 1, alertasNuevas: 1, avisosEncolados: 2 });
    const alerta = prisma.alertaAcceso.create.mock.calls[0][0].data;
    expect(alerta).toMatchObject({
      tenantId: 'ten',
      personaId: 'p1',
      codigo: 'FALTA_A_CLASE_CON_ENTRADA',
      severidad: 'ATENCION',
      claveUnica: 'falta-clase:a1:c1:2026-12-07',
    });
    expect(alerta.mensaje).toContain('07:21');
    expect(avisos.encolar).toHaveBeenCalledWith(
      expect.objectContaining({ tutorId: 't1', tipo: 'FALTA_A_CLASE', claveUnica: 'falta-clase:t1:a1:c1:2026-12-07', alumnoId: 'a1' }),
    );
    expect(avisos.encolar.mock.calls[0][0].titulo).toBe('Sofía no está en su clase de Matemáticas');
  });

  it('solo revisa faltas con 10 minutos o más, para que el maestro corrija un toque', async () => {
    const { svc, prisma } = armar({});
    await svc.ejecutar('ten', AHORA);
    const where = prisma.asistenciaClase.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: 'ten', fecha: '2026-12-07', estado: 'FALTA' });
    expect(where.actualizadaEn.lte.toISOString()).toBe('2026-12-07T16:50:00.000Z');
  });

  it('sin entrada por la puerta no avisa (de eso se encarga la inasistencia)', async () => {
    const { svc, prisma, avisos } = armar({ faltas: [falta()], marcajes: [], vinculos: [{ alumnoId: 'a1', tutorId: 't1' }] });
    const r = await svc.ejecutar('ten', AHORA);
    expect(r.dentroDelPlantel).toBe(0);
    expect(prisma.alertaAcceso.create).not.toHaveBeenCalled();
    expect(avisos.encolar).not.toHaveBeenCalled();
  });

  it('salió antes del pase: no es una pinta, no avisa', async () => {
    const { svc, avisos } = armar({
      faltas: [falta()],
      marcajes: [
        { alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T13:21:00Z'), sentido: 'ENTRADA', exitoso: true },
        { alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T15:00:00Z'), sentido: 'SALIDA', exitoso: true },
      ],
      vinculos: [{ alumnoId: 'a1', tutorId: 't1' }],
    });
    expect((await svc.ejecutar('ten', AHORA)).dentroDelPlantel).toBe(0);
    expect(avisos.encolar).not.toHaveBeenCalled();
  });

  it('alumno dado de baja: no se revisa', async () => {
    const { svc, prisma } = armar({ faltas: [falta({ alumno: { personaId: 'p1', activo: false, persona: { nombre: 'X' } } })] });
    expect((await svc.ejecutar('ten', AHORA)).revisadas).toBe(0);
    expect(prisma.asistenciaMarcaje.findMany).not.toHaveBeenCalled();
  });

  it('idempotente: alerta repetida (P2002) y aviso duplicado no cuentan como nuevos', async () => {
    const choque = new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' });
    const { svc } = armar({
      faltas: [falta()],
      marcajes: [{ alumnoId: 'a1', ocurrioEn: new Date('2026-12-07T13:21:00Z'), sentido: 'ENTRADA', exitoso: true }],
      vinculos: [{ alumnoId: 'a1', tutorId: 't1' }],
      alertaFalla: choque,
      duplicado: true,
    });
    const r = await svc.ejecutar('ten', AHORA);
    expect(r.alertasNuevas).toBe(0);
    expect(r.avisosEncolados).toBe(0);
  });

  it('apagado por omisión: el cron no toca la base', async () => {
    const { svc, prisma } = armar({});
    await svc.trabajoProgramado();
    expect(prisma.tenant.findMany).not.toHaveBeenCalled();
  });
});
