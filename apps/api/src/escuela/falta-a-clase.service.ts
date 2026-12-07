import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from './notificaciones.service';
import {
  claveAlertaFaltaAClase,
  claveAvisoFaltaAClase,
  entradaYSalida,
  ESPERA_ANTES_DE_AVISAR_MIN,
  estadoEnPuerta,
  horaEnZona,
  redactarFaltaConEntrada,
  type PasoDelDia,
} from './dominio/puerta-y-clase';
import { hoyEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';

export interface ResultadoFaltaAClase {
  fecha: string;
  /** Faltas de hoy con más de `ESPERA_ANTES_DE_AVISAR_MIN` minutos que se revisaron. */
  revisadas: number;
  /** De esas, las de alumnos que el torniquete tenía dentro del plantel. */
  dentroDelPlantel: number;
  alertasNuevas: number;
  avisosEncolados: number;
}

/**
 * «Entró a la escuela pero no está en su clase» (Tanda 1, 07-12-2026).
 *
 * Cada 5 minutos revisa las faltas del pase de lista de hoy que tienen al menos
 * 10 minutos (para que el maestro corrija un toque equivocado). Si el
 * torniquete tenía al alumno dentro del plantel en el momento del pase:
 *
 * - levanta una alerta en el panel de alertas de puerta (prefectura y caseta
 *   ya lo miran), y
 * - encola un aviso FALTA_A_CLASE a cada tutor del alumno.
 *
 * Las dos cosas son idempotentes: la alerta por `AlertaAcceso.claveUnica` y el
 * aviso por `Notificacion.claveUnica`. Correr dos veces no avisa dos veces.
 *
 * Apagado por omisión, como inasistencia y el digest: `FALTA_A_CLASE_ACTIVO=true`
 * lo enciende y `FALTA_A_CLASE_TENANTS=id1,id2` lo limita a esos planteles.
 */
@Injectable()
export class FaltaAClaseService {
  private readonly logger = new Logger(FaltaAClaseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly avisos: NotificacionesService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async trabajoProgramado(): Promise<void> {
    if (String(this.config.get('FALTA_A_CLASE_ACTIVO', 'false')) !== 'true') return;
    const allow = String(this.config.get('FALTA_A_CLASE_TENANTS', '') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const tenants = await this.prisma.tenant.findMany({
      where: allow.length > 0 ? { id: { in: allow }, activo: true } : { activo: true },
      select: { id: true },
    });
    for (const t of tenants) {
      try {
        const r = await this.ejecutar(t.id);
        if (r.alertasNuevas > 0 || r.avisosEncolados > 0) {
          this.logger.log(`[${t.id}] ${r.fecha}: ${r.alertasNuevas} alertas, ${r.avisosEncolados} avisos de falta a clase`);
        }
      } catch (e) {
        this.logger.error(`Falta a clase falló en ${t.id}: ${(e as Error).message}`);
      }
    }
  }

  async ejecutar(tenantId: string, ahora: Date = new Date()): Promise<ResultadoFaltaAClase> {
    const zona = zonaEscolar();
    const fecha = hoyEnZona({ ahora, zona });
    const corte = new Date(ahora.getTime() - ESPERA_ANTES_DE_AVISAR_MIN * 60_000);
    const resultado: ResultadoFaltaAClase = { fecha, revisadas: 0, dentroDelPlantel: 0, alertasNuevas: 0, avisosEncolados: 0 };

    const faltas = await this.prisma.asistenciaClase.findMany({
      where: { tenantId, fecha, estado: 'FALTA', actualizadaEn: { lte: corte } },
      select: {
        alumnoId: true,
        cursoId: true,
        actualizadaEn: true,
        curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
        alumno: { select: { personaId: true, activo: true, persona: { select: { nombre: true } } } },
      },
    });
    const vigentes = faltas.filter((f) => f.alumno.activo);
    resultado.revisadas = vigentes.length;
    if (vigentes.length === 0) return resultado;

    const alumnoIds = [...new Set(vigentes.map((f) => f.alumnoId))];
    const dia = ventanaDelDia(fecha, zona);
    const [marcajes, vinculos] = await Promise.all([
      this.prisma.asistenciaMarcaje.findMany({
        where: { tenantId, alumnoId: { in: alumnoIds }, ocurrioEn: { gte: dia.inicio, lt: dia.fin } },
        select: { alumnoId: true, ocurrioEn: true, sentido: true, exitoso: true },
      }),
      this.prisma.relacionTutorAlumno.findMany({
        where: { alumnoId: { in: alumnoIds }, tutor: { tenantId } },
        select: { alumnoId: true, tutorId: true },
      }),
    ]);
    const pasosPorAlumno = new Map<string, PasoDelDia[]>();
    for (const m of marcajes) {
      const lista = pasosPorAlumno.get(m.alumnoId) ?? [];
      lista.push({ ocurrioEn: m.ocurrioEn, sentido: m.sentido, exitoso: m.exitoso });
      pasosPorAlumno.set(m.alumnoId, lista);
    }
    const tutoresPorAlumno = new Map<string, string[]>();
    for (const v of vinculos) {
      const lista = tutoresPorAlumno.get(v.alumnoId) ?? [];
      lista.push(v.tutorId);
      tutoresPorAlumno.set(v.alumnoId, lista);
    }

    for (const f of vigentes) {
      const pasos = pasosPorAlumno.get(f.alumnoId) ?? [];
      // El estado de la puerta en el momento del pase: si salió antes de la clase, no es una «pinta».
      if (estadoEnPuerta(pasos, f.actualizadaEn) !== 'DENTRO') continue;
      resultado.dentroDelPlantel++;

      const nombreCompleto = f.alumno.persona.nombre;
      const materia = f.curso.materia?.nombre ?? f.curso.nombre;
      const { entrada } = entradaYSalida(pasos);
      const texto = redactarFaltaConEntrada({
        nombre: nombreCompleto.split(/\s+/)[0] ?? nombreCompleto,
        materia,
        horaEntrada: entrada ? horaEnZona(entrada, zona) : null,
      });

      if (await this.alerta(tenantId, f, nombreCompleto, texto.alerta, fecha)) resultado.alertasNuevas++;

      for (const tutorId of tutoresPorAlumno.get(f.alumnoId) ?? []) {
        const { duplicado } = await this.avisos.encolar({
          tenantId,
          tutorId,
          tipo: 'FALTA_A_CLASE',
          claveUnica: claveAvisoFaltaAClase(tutorId, f.alumnoId, f.cursoId, fecha),
          titulo: texto.titulo,
          cuerpo: texto.cuerpo,
          alumnoId: f.alumnoId,
        });
        if (!duplicado) resultado.avisosEncolados++;
      }
    }
    return resultado;
  }

  /** `true` si la alerta es nueva; `false` si ya existía (idempotente por `claveUnica`). */
  private async alerta(
    tenantId: string,
    f: { alumnoId: string; cursoId: string; actualizadaEn: Date; alumno: { personaId: string } },
    personaNombre: string,
    mensaje: string,
    fecha: string,
  ): Promise<boolean> {
    try {
      await this.prisma.alertaAcceso.create({
        data: {
          tenantId,
          personaId: f.alumno.personaId,
          personaNombre,
          reglaNombre: 'Entró pero no está en clase',
          codigo: 'FALTA_A_CLASE_CON_ENTRADA',
          severidad: 'ATENCION',
          mensaje,
          ocurrioEn: f.actualizadaEn,
          claveUnica: claveAlertaFaltaAClase(f.alumnoId, f.cursoId, fecha),
        },
      });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
      throw err;
    }
  }
}
