import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { puntosMaximosRubrica, tutorPuedeEntregar } from './dominio/lms';

@Injectable()
export class LmsService {
  constructor(private readonly prisma: PrismaService) {}

  grupos(tenantId: string) {
    return this.prisma.grupoEscolar.findMany({
      where: { tenantId },
      include: { ciclo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  cursos(tenantId: string) {
    return this.prisma.curso.findMany({
      where: { tenantId },
      include: {
        grupo: true,
        tareas: { include: { _count: { select: { entregas: true, comentarios: true } } } },
        materiales: true,
        _count: { select: { materiales: true, tareas: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async curso(tenantId: string, cursoId: string) {
    const curso = await this.prisma.curso.findFirst({
      where: { id: cursoId, tenantId },
      include: {
        grupo: true,
        materiales: { orderBy: { creadoEn: 'desc' } },
        tareas: {
          include: {
            comentarios: { orderBy: { creadoEn: 'asc' } },
            entregas: true,
            rubrica: { include: { criterios: true } },
          },
          orderBy: { titulo: 'asc' },
        },
        rubricas: { include: { criterios: true } },
      },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    return curso;
  }

  crearCurso(tenantId: string, grupoId: string, nombre: string, docenteUsuarioId?: string) {
    return this.prisma.curso.create({
      data: { tenantId, grupoId, nombre, docenteUsuarioId },
    });
  }

  crearTarea(
    cursoId: string,
    titulo: string,
    descripcion: string,
    venceEn?: Date,
    rubricaId?: string,
  ) {
    return this.prisma.tarea.create({
      data: { cursoId, titulo, descripcion, venceEn, rubricaId },
    });
  }

  /** Solo URL — no subimos binarios de menores. */
  agregarMaterial(cursoId: string, titulo: string, url: string, tareaId?: string) {
    return this.prisma.materialCurso.create({
      data: { cursoId, titulo, url, tareaId },
    });
  }

  comentarios(tareaId: string) {
    return this.prisma.comentarioTarea.findMany({
      where: { tareaId },
      include: {
        autorUsuario: { select: { id: true, nombre: true, email: true, rol: true } },
        autorTutor: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { creadoEn: 'asc' },
    });
  }

  comentar(
    tareaId: string,
    cuerpo: string,
    autor: { autorUsuarioId?: string; autorTutorId?: string },
  ) {
    return this.prisma.comentarioTarea.create({
      data: {
        tareaId,
        cuerpo,
        autorUsuarioId: autor.autorUsuarioId,
        autorTutorId: autor.autorTutorId,
      },
      include: {
        autorUsuario: { select: { id: true, nombre: true, email: true, rol: true } },
        autorTutor: { select: { id: true, nombre: true, email: true } },
      },
    });
  }

  rubricas(tenantId: string, cursoId?: string) {
    return this.prisma.rubrica.findMany({
      where: { tenantId, ...(cursoId ? { cursoId } : {}) },
      include: { criterios: true },
      orderBy: { nombre: 'asc' },
    });
  }

  crearRubrica(tenantId: string, nombre: string, cursoId?: string) {
    return this.prisma.rubrica.create({
      data: { tenantId, nombre, cursoId },
      include: { criterios: true },
    });
  }

  async agregarCriterio(rubricaId: string, nombre: string, maxPuntos: number) {
    const criterio = await this.prisma.criterioRubrica.create({
      data: { rubricaId, nombre, maxPuntos },
    });
    const rubrica = await this.prisma.rubrica.findUnique({
      where: { id: rubricaId },
      include: { criterios: true },
    });
    return {
      criterio,
      puntosMaximos: puntosMaximosRubrica(rubrica?.criterios ?? []),
    };
  }

  async puntosMaximos(rubricaId: string) {
    const rubrica = await this.prisma.rubrica.findUnique({
      where: { id: rubricaId },
      include: { criterios: true },
    });
    if (!rubrica) throw new NotFoundException('Rúbrica no encontrada');
    return { rubricaId, puntosMaximos: puntosMaximosRubrica(rubrica.criterios) };
  }

  eventosCalendario(tenantId: string, desde?: Date, hasta?: Date) {
    return this.prisma.eventoCalendario.findMany({
      where: {
        tenantId,
        ...(desde || hasta
          ? {
              inicia: {
                ...(desde ? { gte: desde } : {}),
                ...(hasta ? { lte: hasta } : {}),
              },
            }
          : {}),
      },
      include: { curso: { select: { id: true, nombre: true } } },
      orderBy: { inicia: 'asc' },
    });
  }

  crearEvento(
    tenantId: string,
    titulo: string,
    inicia: Date,
    termina: Date,
    cursoId?: string,
  ) {
    return this.prisma.eventoCalendario.create({
      data: { tenantId, titulo, inicia, termina, cursoId },
    });
  }

  /**
   * Entrega de tarea. Si el actor es TUTOR, alumnoId debe estar en RelacionTutorAlumno.
   */
  async entregar(
    tareaId: string,
    alumnoId: string,
    actor: { usuarioId: string; rol: string },
  ) {
    if (actor.rol === 'TUTOR') {
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: actor.usuarioId },
        select: { tutorId: true },
      });
      const relacion = usuario?.tutorId
        ? await this.prisma.relacionTutorAlumno.findUnique({
            where: {
              tutorId_alumnoId: { tutorId: usuario.tutorId, alumnoId },
            },
          })
        : null;
      const veredicto = tutorPuedeEntregar({
        rol: actor.rol,
        tutorId: usuario?.tutorId,
        relacionExiste: Boolean(relacion),
      });
      if (!veredicto.ok) {
        throw new ForbiddenException({
          error: veredicto.codigo,
          message:
            veredicto.codigo === 'ALUMNO_NO_VINCULADO'
              ? 'No puedes entregar por un alumno que no está vinculado a tu expediente'
              : 'Tu usuario tutor no tiene expediente de familia',
        });
      }
    }

    return this.prisma.entrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { enviadaEn: new Date() },
      create: { tareaId, alumnoId },
    });
  }
}
