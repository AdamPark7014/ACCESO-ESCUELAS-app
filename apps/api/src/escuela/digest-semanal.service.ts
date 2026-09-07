import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AcumuladoService } from './acumulado.service';
import { NotificacionesService } from './notificaciones.service';
import {
  armarDigestSemanal,
  claveDigest,
  promedioDe,
  type HijoParaDigest,
} from './dominio/digest-semanal';
import { hoyEnZona, inicioDelDiaEnZona, zonaEscolar } from './dominio/zona-escolar';

/**
 * Digest semanal a tutores (Bergman & Chan 2021).
 *
 * Un aviso por tutor y por semana con tres datos por hijo: faltas del periodo
 * (con moda del grupo), promedio y entregas pendientes de los próximos 7 días.
 * Apagado por omisión (`DIGEST_SEMANAL_ACTIVO`); allowlist opcional como
 * inasistencia. Dirección puede forzarlo con POST …/avisos/digest-semanal.
 */
@Injectable()
export class DigestSemanalService {
  private readonly logger = new Logger(DigestSemanalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly acumulado: AcumuladoService,
    private readonly avisos: NotificacionesService,
  ) {}

  /** Lunes 7:00 America/Mexico_City ≈ 13:00 UTC (sin DST en la CDMX). */
  @Cron('0 13 * * 1')
  async trabajoProgramado(): Promise<void> {
    if (String(this.config.get('DIGEST_SEMANAL_ACTIVO', 'false')) !== 'true') return;

    const allow = String(this.config.get('DIGEST_SEMANAL_TENANTS', '') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const tenants = await this.prisma.tenant.findMany({
      where: allow.length > 0 ? { id: { in: allow } } : undefined,
      select: { id: true },
    });
    for (const t of tenants) {
      try {
        const r = await this.ejecutar(t.id);
        if (r.encolados > 0) {
          this.logger.log(`[${t.id}] digest: ${r.encolados} encolados, ${r.omitidos} omitidos`);
        }
      } catch (e) {
        this.logger.error(`Digest semanal falló en ${t.id}: ${(e as Error).message}`);
      }
    }
  }

  async ejecutar(tenantId: string): Promise<{
    encolados: number;
    omitidos: number;
    tutores: number;
    semana: string;
  }> {
    const zona = zonaEscolar();
    const hoy = hoyEnZona({ zona });
    const semana = claveDigest('x', hoy).split(':')[2]!;

    const vinculos = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutor: { tenantId }, alumno: { tenantId, activo: true } },
      select: { tutorId: true, alumnoId: true },
    });
    const porTutor = new Map<string, string[]>();
    for (const v of vinculos) {
      const lista = porTutor.get(v.tutorId) ?? [];
      lista.push(v.alumnoId);
      porTutor.set(v.tutorId, lista);
    }

    let encolados = 0;
    let omitidos = 0;

    for (const [tutorId, alumnoIds] of porTutor) {
      const hijos = await this.datosDelTutor(tenantId, tutorId, alumnoIds, hoy, zona);
      const armado = armarDigestSemanal(hijos);
      if (!armado) {
        omitidos++;
        continue;
      }

      const { duplicado } = await this.avisos.encolar({
        tenantId,
        tutorId,
        tipo: 'DIGEST_SEMANAL',
        claveUnica: claveDigest(tutorId, hoy),
        titulo: armado.titulo,
        cuerpo: armado.cuerpo,
        // El primer hijo nombra la plantilla WA; el cuerpo habla de todos.
        alumnoId: alumnoIds[0] ?? null,
      });
      if (duplicado) omitidos++;
      else encolados++;
    }

    return { encolados, omitidos, tutores: porTutor.size, semana };
  }

  private async datosDelTutor(
    tenantId: string,
    tutorId: string,
    alumnoIds: string[],
    hoy: string,
    zona: string,
  ): Promise<HijoParaDigest[]> {
    const [acums, califs, pendientes] = await Promise.all([
      this.acumulado.delTutor(tenantId, tutorId),
      this.prisma.calificacion.findMany({
        where: { tenantId, alumnoId: { in: alumnoIds } },
        select: { alumnoId: true, valor: true },
      }),
      this.pendientesPorAlumno(tenantId, alumnoIds, hoy, zona),
    ]);

    const valoresPorAlumno = new Map<string, number[]>();
    for (const c of califs) {
      const lista = valoresPorAlumno.get(c.alumnoId) ?? [];
      lista.push(c.valor);
      valoresPorAlumno.set(c.alumnoId, lista);
    }

    return acums.map((a) => ({
      nombre: a.nombre.split(/\s+/)[0] ?? a.nombre,
      faltas: a.faltas,
      faltasTipicasDelGrupo: a.faltasTipicasDelGrupo,
      promedio: promedioDe(valoresPorAlumno.get(a.alumnoId) ?? []),
      entregasPendientes: pendientes.get(a.alumnoId) ?? 0,
    }));
  }

  /**
   * Tareas que vencen en los próximos 7 días sin `Entrega` de ese alumno.
   * Una sola pasada: tareas del grupo × entregas existentes.
   */
  private async pendientesPorAlumno(
    tenantId: string,
    alumnoIds: string[],
    hoy: string,
    zona: string,
  ): Promise<Map<string, number>> {
    const contador = new Map<string, number>();
    for (const id of alumnoIds) contador.set(id, 0);
    if (alumnoIds.length === 0) return contador;

    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, id: { in: alumnoIds } },
      select: { id: true, grupoId: true },
    });
    const grupoIds = [...new Set(alumnos.map((a) => a.grupoId).filter((g): g is string => !!g))];
    if (grupoIds.length === 0) return contador;

    const desde = inicioDelDiaEnZona(hoy, zona);
    const hasta = new Date(desde.getTime() + 7 * 86_400_000);

    const tareas = await this.prisma.tarea.findMany({
      where: {
        venceEn: { gte: desde, lt: hasta },
        curso: { tenantId, grupoId: { in: grupoIds } },
      },
      select: { id: true, curso: { select: { grupoId: true } } },
    });
    if (tareas.length === 0) return contador;

    const tareaIds = tareas.map((t) => t.id);
    const entregas = await this.prisma.entrega.findMany({
      where: { tareaId: { in: tareaIds }, alumnoId: { in: alumnoIds } },
      select: { tareaId: true, alumnoId: true },
    });
    const entregado = new Set(entregas.map((e) => `${e.alumnoId}:${e.tareaId}`));

    const alumnosPorGrupo = new Map<string, string[]>();
    for (const a of alumnos) {
      if (!a.grupoId) continue;
      const lista = alumnosPorGrupo.get(a.grupoId) ?? [];
      lista.push(a.id);
      alumnosPorGrupo.set(a.grupoId, lista);
    }

    for (const t of tareas) {
      const delGrupo = alumnosPorGrupo.get(t.curso.grupoId) ?? [];
      for (const alumnoId of delGrupo) {
        if (entregado.has(`${alumnoId}:${t.id}`)) continue;
        contador.set(alumnoId, (contador.get(alumnoId) ?? 0) + 1);
      }
    }
    return contador;
  }
}
