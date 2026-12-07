import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from './notificaciones.service';
import { entradaYSalida, horaEnZona, type PasoDelDia } from './dominio/puerta-y-clase';
import {
  armarResumenDiario,
  claveResumenDiario,
  siguienteDiaDeClases,
  type HijoParaResumen,
} from './dominio/resumen-diario';
import { hoyEnZona, ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';
import { cursosPorAlumno } from './inscripcion-seccion';

export interface ResultadoResumenDiario {
  fecha: string;
  tutores: number;
  encolados: number;
  omitidos: number;
  /** El plantel no tuvo un solo paso ni un solo pase de lista hoy: día sin clases, no se manda nada. */
  sinClasesHoy: boolean;
}

/**
 * El resumen de las 7 pm a cada familia (Tanda 1, 07-12-2026).
 *
 * Un aviso por tutor y por día con, por cada hijo: entrada y salida, en cuántas
 * clases estuvo (y en cuáles tiene falta), cuántas tareas entrega el siguiente
 * día de clases y las calificaciones publicadas hoy.
 *
 * Todo el plantel se lee en pocas consultas, no por tutor: el digest semanal ya
 * aprendió que un bucle de padres que consulta por padre son mil consultas.
 *
 * Apagado por omisión: `RESUMEN_DIARIO_ACTIVO=true` lo enciende y
 * `RESUMEN_DIARIO_TENANTS=id1,id2` lo limita. Dirección puede dispararlo a mano.
 */
@Injectable()
export class ResumenDiarioService {
  private readonly logger = new Logger(ResumenDiarioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly avisos: NotificacionesService,
  ) {}

  /** 19:00 en la CDMX de lunes a viernes ≈ 01:00 UTC de martes a sábado (la CDMX no cambia de horario). */
  @Cron('0 1 * * 2-6')
  async trabajoProgramado(): Promise<void> {
    if (String(this.config.get('RESUMEN_DIARIO_ACTIVO', 'false')) !== 'true') return;
    const allow = String(this.config.get('RESUMEN_DIARIO_TENANTS', '') ?? '')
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
        if (r.encolados > 0) this.logger.log(`[${t.id}] resumen diario ${r.fecha}: ${r.encolados} encolados, ${r.omitidos} omitidos`);
      } catch (e) {
        this.logger.error(`Resumen diario falló en ${t.id}: ${(e as Error).message}`);
      }
    }
  }

  async ejecutar(tenantId: string, ahora: Date = new Date()): Promise<ResultadoResumenDiario> {
    const zona = zonaEscolar();
    const hoy = hoyEnZona({ ahora, zona });
    const r: ResultadoResumenDiario = { fecha: hoy, tutores: 0, encolados: 0, omitidos: 0, sinClasesHoy: false };

    const vinculos = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutor: { tenantId }, alumno: { tenantId, activo: true } },
      select: {
        tutorId: true,
        alumnoId: true,
        alumno: { select: { grupoId: true, persona: { select: { nombre: true } } } },
      },
    });
    if (vinculos.length === 0) return r;

    const alumnoIds = [...new Set(vinculos.map((v) => v.alumnoId))];
    // Bloque 3: las tareas de cada hijo salen de los cursos en los que está inscrito.
    const cursosDelAlumno = await cursosPorAlumno(this.prisma, tenantId, alumnoIds);
    const cursoIds = [...new Set([...cursosDelAlumno.values()].flat())];
    const dia = ventanaDelDia(hoy, zona);

    // Solo los de todo el plantel: uno de un solo nivel no cambia «para mañana» de los demás.
    const noLaborables = await this.prisma.diaNoLaborable.findMany({
      where: { tenantId, nivel: null, fecha: { gt: new Date(`${hoy}T00:00:00Z`) } },
      select: { fecha: true },
      orderBy: { fecha: 'asc' },
      take: 60,
    });
    const festivos = new Set(noLaborables.map((d) => d.fecha.toISOString().slice(0, 10)));
    const siguiente = siguienteDiaDeClases(hoy, (f) => festivos.has(f));
    const diaSiguiente = ventanaDelDia(siguiente, zona);

    const [marcajes, pases, tareas, calificadas] = await Promise.all([
      this.prisma.asistenciaMarcaje.findMany({
        where: { tenantId, alumnoId: { in: alumnoIds }, ocurrioEn: { gte: dia.inicio, lt: dia.fin } },
        select: { alumnoId: true, ocurrioEn: true, sentido: true, exitoso: true },
      }),
      this.prisma.asistenciaClase.findMany({
        where: { tenantId, alumnoId: { in: alumnoIds }, fecha: hoy },
        select: { alumnoId: true, estado: true, curso: { select: { nombre: true, materia: { select: { nombre: true } } } } },
      }),
      cursoIds.length === 0
        ? Promise.resolve([])
        : this.prisma.tarea.findMany({
            where: { venceEn: { gte: diaSiguiente.inicio, lt: diaSiguiente.fin }, curso: { tenantId }, cursoId: { in: cursoIds } },
            select: {
              id: true,
              cursoId: true,
              curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
              entregas: { where: { alumnoId: { in: alumnoIds } }, select: { alumnoId: true } },
            },
          }),
      this.prisma.entrega.findMany({
        where: {
          alumnoId: { in: alumnoIds },
          calificadaEn: { gte: dia.inicio, lt: dia.fin },
          calificacion: { not: null },
          // Lo que sigue en borrador no lo ve la familia.
          tarea: { notasEnBorrador: false, curso: { tenantId } },
        },
        select: {
          alumnoId: true,
          calificacion: true,
          tarea: { select: { puntos: true, curso: { select: { nombre: true, materia: { select: { nombre: true } } } } } },
        },
      }),
    ]);

    // Un día sin un solo paso ni un pase de lista en todo el plantel es un día sin clases (festivo, suspensión).
    if (marcajes.length === 0 && pases.length === 0) {
      r.sinClasesHoy = true;
      return r;
    }

    const hijos = new Map<string, HijoParaResumen>();
    for (const v of vinculos) {
      if (hijos.has(v.alumnoId)) continue;
      const nombre = v.alumno.persona.nombre;
      hijos.set(v.alumnoId, {
        nombre: nombre.split(/\s+/)[0] ?? nombre,
        entrada: null,
        salida: null,
        clasesConLista: 0,
        clasesAsistidas: 0,
        faltasEn: [],
        tareasParaManana: [],
        calificacionesNuevas: [],
      });
    }

    const pasos = new Map<string, PasoDelDia[]>();
    for (const m of marcajes) {
      const lista = pasos.get(m.alumnoId) ?? [];
      lista.push({ ocurrioEn: m.ocurrioEn, sentido: m.sentido, exitoso: m.exitoso });
      pasos.set(m.alumnoId, lista);
    }
    for (const [alumnoId, lista] of pasos) {
      const h = hijos.get(alumnoId);
      if (!h) continue;
      const { entrada, salida } = entradaYSalida(lista);
      h.entrada = entrada ? horaEnZona(entrada, zona) : null;
      h.salida = salida ? horaEnZona(salida, zona) : null;
    }

    for (const p of pases) {
      const h = hijos.get(p.alumnoId);
      if (!h) continue;
      h.clasesConLista++;
      if (p.estado === 'FALTA') h.faltasEn.push(p.curso.materia?.nombre ?? p.curso.nombre);
      else h.clasesAsistidas++;
    }

    const alumnosPorCurso = new Map<string, string[]>();
    for (const [alumnoId, cursos] of cursosDelAlumno) {
      for (const c of cursos) alumnosPorCurso.set(c, [...(alumnosPorCurso.get(c) ?? []), alumnoId]);
    }
    for (const t of tareas) {
      const entregaron = new Set(t.entregas.map((e) => e.alumnoId));
      const materia = t.curso.materia?.nombre ?? t.curso.nombre;
      for (const alumnoId of alumnosPorCurso.get(t.cursoId) ?? []) {
        if (entregaron.has(alumnoId)) continue;
        hijos.get(alumnoId)?.tareasParaManana.push({ materia });
      }
    }

    for (const c of calificadas) {
      if (c.calificacion === null) continue;
      hijos.get(c.alumnoId)?.calificacionesNuevas.push({
        materia: c.tarea.curso.materia?.nombre ?? c.tarea.curso.nombre,
        valor: c.calificacion,
        puntos: c.tarea.puntos,
      });
    }

    const porTutor = new Map<string, string[]>();
    for (const v of vinculos) {
      const lista = porTutor.get(v.tutorId) ?? [];
      lista.push(v.alumnoId);
      porTutor.set(v.tutorId, lista);
    }
    r.tutores = porTutor.size;

    for (const [tutorId, ids] of porTutor) {
      const armado = armarResumenDiario(
        ids.map((id) => hijos.get(id)).filter((h): h is HijoParaResumen => !!h),
        hoy,
        siguiente,
      );
      if (!armado) {
        r.omitidos++;
        continue;
      }
      const { duplicado } = await this.avisos.encolar({
        tenantId,
        tutorId,
        tipo: 'RESUMEN_DIARIO',
        claveUnica: claveResumenDiario(tutorId, hoy),
        titulo: armado.titulo,
        cuerpo: armado.cuerpo,
        alumnoId: ids[0] ?? null,
      });
      if (duplicado) r.omitidos++;
      else r.encolados++;
    }
    return r;
  }
}
