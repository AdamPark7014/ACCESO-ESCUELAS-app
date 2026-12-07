import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loQueSigue } from './dominio/lo-que-sigue';
import { zonaEscolar } from './dominio/zona-escolar';
import { dondeUnidadPublicada } from './dominio/unidades';
import { cursosDe } from './inscripcion-seccion';

/**
 * «Lo que sigue» de un alumno. Quien llama ya revisó que puede verlo (el
 * propio alumno o su tutor); aquí solo se arma, siempre con su propia entrega.
 */
@Injectable()
export class LoQueSigueService {
  constructor(private readonly prisma: PrismaService) {}

  async deAlumno(tenantId: string, alumnoId: string, ahora = new Date()) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true },
      select: { id: true, grupoId: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    if (!alumno.grupoId) return loQueSigue([], ahora, zonaEscolar());

    const tareas = await this.prisma.tarea.findMany({
      where: {
        // Bloque 3: las tareas de las clases en las que está inscrito.
        curso: { tenantId, ...cursosDe(alumno.id) },
        // Lo que venció hace más de 60 días no es «lo que sigue» (salvo sin fecha).
        OR: [{ venceEn: null }, { venceEn: { gte: new Date(ahora.getTime() - 60 * 86_400_000) } }],
        // Tanda 2: nada de una unidad que el maestro no ha publicado.
        AND: [dondeUnidadPublicada(ahora)],
      },
      select: {
        id: true,
        titulo: true,
        venceEn: true,
        abreEn: true,
        cierraEn: true,
        aceptaTarde: true,
        tipoEntrega: true,
        intentosMax: true,
        cuestionario: { select: { minutos: true } },
        cursoId: true,
        curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
        entregas: {
          where: { alumnoId },
          select: {
            calificacion: true,
            calificadaEn: true,
            exenta: true,
            creadaPorExencion: true,
            observacion: true,
          },
        },
        intentos: {
          where: { alumnoId },
          orderBy: { numero: 'desc' },
          select: { estado: true, observacion: true },
        },
        excepciones: { where: { alumnoId }, select: { venceEn: true, intentosExtra: true } },
      },
    });

    return loQueSigue(
      tareas.map((t) => ({
        id: t.id,
        titulo: t.titulo,
        curso: t.curso.materia?.nombre ?? t.curso.nombre,
        cursoId: t.cursoId,
        venceEn: t.venceEn,
        abreEn: t.abreEn,
        cierraEn: t.cierraEn,
        aceptaTarde: t.aceptaTarde,
        tipoEntrega: t.tipoEntrega,
        entregada: t.entregas.length > 0 && !t.entregas[0].creadaPorExencion,
        exenta: t.entregas[0]?.exenta ?? false,
        devuelta: t.intentos[0]?.estado === 'DEVUELTO',
        calificacion: t.entregas[0]?.calificacion ?? null,
        calificadaEn: t.entregas[0]?.calificadaEn ?? null,
        venceEnPropio: t.excepciones[0]?.venceEn ?? null,
        intentosExtra: t.excepciones[0]?.intentosExtra ?? 0,
        intentosDevueltos: t.intentos.filter((i) => i.estado === 'DEVUELTO').length,
        observacionDevuelta: t.intentos[0]?.observacion ?? null,
        cuestionarioMinutos: t.cuestionario ? t.cuestionario.minutos : undefined,
        intentosUsados: t.intentos.length,
        intentosMax: t.intentosMax,
        observacion: t.entregas[0]?.observacion ?? null,
      })),
      ahora,
      zonaEscolar(),
    );
  }
}
