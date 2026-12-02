import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loQueSigue } from './dominio/lo-que-sigue';
import { zonaEscolar } from './dominio/zona-escolar';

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
      where: { curso: { tenantId, grupoId: alumno.grupoId } },
      select: {
        id: true,
        titulo: true,
        venceEn: true,
        abreEn: true,
        cierraEn: true,
        aceptaTarde: true,
        tipoEntrega: true,
        curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
        entregas: {
          where: { alumnoId },
          select: { calificacion: true, calificadaEn: true },
        },
        excepciones: { where: { alumnoId }, select: { venceEn: true } },
      },
    });

    return loQueSigue(
      tareas.map((t) => ({
        id: t.id,
        titulo: t.titulo,
        curso: t.curso.materia?.nombre ?? t.curso.nombre,
        venceEn: t.venceEn,
        abreEn: t.abreEn,
        cierraEn: t.cierraEn,
        aceptaTarde: t.aceptaTarde,
        tipoEntrega: t.tipoEntrega,
        entregada: t.entregas.length > 0,
        calificacion: t.entregas[0]?.calificacion ?? null,
        calificadaEn: t.entregas[0]?.calificadaEn ?? null,
        venceEnPropio: t.excepciones[0]?.venceEn ?? null,
      })),
      ahora,
      zonaEscolar(),
    );
  }
}
