import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';
import { ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';

/** Hasta cuándo se recupera sola una lectura sin asistencia. Más atrás, dirección la reprocesa a mano. */
const HORAS_DE_RESCATE = 48;
/** Margen para no pisar la proyección que el sondeo está haciendo en este momento. */
const MINUTOS_DE_GRACIA = 2;

@Injectable()
export class AsistenciaService {
  private readonly logger = new Logger(AsistenciaService.name);

  /** Sobrescribible en pruebas. */
  ahora: () => Date = () => new Date();

  constructor(
    private readonly prisma: PrismaService,
    private readonly proyeccion: AsistenciaProyeccionService,
  ) {}

  /**
   * Red de seguridad: si una lectura se guardó pero su asistencia falló (la
   * base se cortó a la mitad, se reinició la API), se completa sola. Sin esto
   * el niño quedaba como ausente hasta que alguien lo notara.
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async rescatarLecturasPendientes(): Promise<void> {
    const ahora = this.ahora().getTime();
    const recibidoEn = {
      gte: new Date(ahora - HORAS_DE_RESCATE * 3_600_000),
      lt: new Date(ahora - MINUTOS_DE_GRACIA * 60_000),
    };
    try {
      const tenants = await this.prisma.tenant.findMany({ where: { activo: true }, select: { id: true } });
      for (const t of tenants) {
        const { creados } = await this.proyectarDesdeEventos(t.id, recibidoEn);
        if (creados > 0) this.logger.warn(`[${t.id}] ${creados} asistencia(s) recuperadas de lecturas pendientes.`);
      }
    } catch (e) {
      this.logger.error(`No se pudieron revisar las lecturas pendientes: ${(e as Error).message}`);
    }
  }

  async proyectarDesdeEventos(tenantId: string, recibidoEn?: { gte: Date; lt: Date }) {
    const eventos = await this.prisma.eventoAcceso.findMany({
      where: {
        asistencia: null,
        persona: { tenantId, tipo: 'ALUMNO' },
        ...(recibidoEn ? { recibidoEn } : {}),
      },
      select: {
        id: true,
        personaId: true,
        puertaId: true,
        ocurrioEn: true,
        exitoso: true,
      },
      orderBy: { ocurrioEn: 'asc' },
      take: 500,
    });

    let creados = 0;
    for (const e of eventos) {
      try {
        if (await this.proyeccion.proyectarEventoCreado(e)) creados++;
      } catch (err) {
        // Una lectura mala no puede dejar sin asistencia a las demás.
        this.logger.warn(`Lectura ${e.id} sin proyectar: ${(err as Error).message}`);
      }
    }
    return { creados };
  }

  /**
   * Marcajes de un día del calendario ESCOLAR. La ventana se calcula en la
   * zona del colegio: en UTC, la salida de las 15:00 y la entrada del día
   * siguiente podían caer en el mismo cajón.
   */
  async delDia(
    tenantId: string,
    fechaIso: string,
    opts?: {
      tutorId?: string;
      grupoIds?: string[];
      grupoId?: string;
      /** Recorte de una dirección con nivel o carrera (decisión de Adam, 05-12-2026). */
      donde?: Prisma.AlumnoWhereInput;
    },
  ) {
    const { inicio, fin } = ventanaDelDia(fechaIso, zonaEscolar());
    const porQuien: Prisma.AlumnoWhereInput | undefined = opts?.tutorId
      ? { tutores: { some: { tutorId: opts.tutorId } } }
      : opts?.grupoId
        ? { grupoId: opts.grupoId }
        : opts?.grupoIds
          ? { grupoId: { in: opts.grupoIds } }
          : undefined;
    const alumnoWhere: Prisma.AlumnoWhereInput | undefined = opts?.donde
      ? porQuien
        ? { AND: [porQuien, opts.donde] }
        : opts.donde
      : porQuien;
    return this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        ...(alumnoWhere ? { alumno: alumnoWhere } : {}),
      },
      include: { alumno: { select: {
        id: true,
        activo: true,
        nivel: true,
        grupoId: true,
        persona: { select: { id: true, nombre: true } },
        grupo: { select: { id: true, nombre: true, nivel: true } },
      } } },
      orderBy: { ocurrioEn: 'asc' },
    });
  }
}
