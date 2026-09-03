import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LmsService {
  constructor(private readonly prisma: PrismaService) {}

  cursos(tenantId: string) {
    return this.prisma.curso.findMany({
      where: { tenantId },
      include: { grupo: true, tareas: true },
      orderBy: { nombre: 'asc' },
    });
  }

  crearCurso(tenantId: string, grupoId: string, nombre: string, docenteUsuarioId?: string) {
    return this.prisma.curso.create({
      data: { tenantId, grupoId, nombre, docenteUsuarioId },
    });
  }

  crearTarea(cursoId: string, titulo: string, descripcion: string, venceEn?: Date) {
    return this.prisma.tarea.create({
      data: { cursoId, titulo, descripcion, venceEn },
    });
  }

  entregar(tareaId: string, alumnoId: string) {
    return this.prisma.entrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { enviadaEn: new Date() },
      create: { tareaId, alumnoId },
    });
  }
}
