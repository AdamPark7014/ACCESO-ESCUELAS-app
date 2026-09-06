import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { puntosMaximosRubrica, tutorPuedeEntregar } from './dominio/lms';

/**
 * Recorte del aula. Ausente = dirección/administración, que sí ve el plantel
 * entero.
 *
 * Dos recortes distintos usan la misma forma:
 *
 * - **TUTOR**: solo `grupoIds`, los grupos de sus hijos.
 * - **DOCENTE**: además `cursoIds` (S3-ACADEMICO), los cursos que da HOY según
 *   `DocenteCurso`. Se recorta por curso y no solo por grupo porque un maestro
 *   de secundaria da una materia de un grupo, no el grupo entero: con el
 *   recorte por grupo vería también las tareas y los materiales de los otros
 *   siete maestros de ese salón.
 */
export interface AlcanceAula {
  grupoIds: string[];
  /** Si viene, manda sobre `grupoIds` para todo lo que sea un curso. */
  cursoIds?: string[];
}

@Injectable()
export class LmsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Grupos donde están los hijos del tutor. Mismo criterio que ya aplican
   * asistencia, boletas y cargos vía RelacionTutorAlumno; el aula era la
   * única puerta que seguía abierta al plantel completo.
   */
  async gruposDelTutor(tenantId: string, tutorId: string): Promise<string[]> {
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, tutores: { some: { tutorId } } },
      select: { grupoId: true },
    });
    const ids = alumnos
      .map((a) => a.grupoId)
      .filter((g): g is string => typeof g === 'string' && g.length > 0);
    return [...new Set(ids)];
  }

  grupos(tenantId: string, alcance?: AlcanceAula) {
    return this.prisma.grupoEscolar.findMany({
      where: { tenantId, ...(alcance ? { id: { in: alcance.grupoIds } } : {}) },
      include: { ciclo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /**
   * S3-ACADEMICO — el recorte por curso (docente) gana sobre el recorte por
   * grupo (tutor); nunca vienen los dos a la vez.
   */
  private recorteDeCursos(alcance?: AlcanceAula) {
    if (!alcance) return {};
    if (alcance.cursoIds) return { id: { in: alcance.cursoIds } };
    return { grupoId: { in: alcance.grupoIds } };
  }

  cursos(tenantId: string, alcance?: AlcanceAula) {
    return this.prisma.curso.findMany({
      where: { tenantId, ...this.recorteDeCursos(alcance) },
      include: {
        grupo: true,
        tareas: { include: { _count: { select: { entregas: true, comentarios: true } } } },
        materiales: true,
        _count: { select: { materiales: true, tareas: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async curso(tenantId: string, cursoId: string, alcance?: AlcanceAula) {
    // El recorte del docente también viaja en `id`, así que no se puede
    // esparcir junto al `id: cursoId` — el segundo pisaría al primero y un
    // docente pidiendo un curso ajeno recibiría uno suyo en su lugar.
    const recorte = this.recorteDeCursos(alcance);
    const curso = await this.prisma.curso.findFirst({
      where: {
        id: cursoId,
        tenantId,
        ...('id' in recorte ? { AND: [{ id: recorte.id }] } : recorte),
      },
      include: {
        grupo: true,
        materia: true, // S3-ACADEMICO
        docentes: {
          include: { usuario: { select: { id: true, nombre: true, email: true } } },
          orderBy: { desde: 'asc' },
        },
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

  /**
   * S3-ACADEMICO — `docenteUsuarioId` se sigue escribiendo por compatibilidad,
   * pero quien manda para el acceso es `DocenteCurso`: si viene un docente, se
   * crea también su asignación TITULAR vigente. Si no, el curso nacería sin
   * nadie que lo pueda ver.
   */
  async crearCurso(
    tenantId: string,
    grupoId: string,
    nombre: string,
    docenteUsuarioId?: string,
    materiaId?: string,
  ) {
    const curso = await this.prisma.curso.create({
      data: { tenantId, grupoId, nombre, docenteUsuarioId, materiaId },
    });
    if (docenteUsuarioId) {
      await this.prisma.docenteCurso.create({
        data: {
          tenantId,
          cursoId: curso.id,
          usuarioId: docenteUsuarioId,
          papel: 'TITULAR',
          desde: new Date(),
        },
      });
    }
    return curso;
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

  /**
   * S3-ACADEMICO — con `alcance.cursoIds` (docente) la lista se recorta a sus
   * cursos más las rúbricas sueltas, que son plantillas del plantel y no
   * llevan datos de ningún grupo.
   */
  rubricas(tenantId: string, cursoId?: string, alcance?: AlcanceAula) {
    return this.prisma.rubrica.findMany({
      where: {
        tenantId,
        ...(cursoId
          ? { cursoId }
          : alcance?.cursoIds
            ? { OR: [{ cursoId: null }, { cursoId: { in: alcance.cursoIds } }] }
            : {}),
      },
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

  eventosCalendario(
    tenantId: string,
    desde?: Date,
    hasta?: Date,
    alcance?: AlcanceAula,
  ) {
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
        // Un evento sin curso es del plantel (junta general, suspensión) y
        // el tutor sí debe verlo. Los de un curso, solo si es de su hijo.
        // S3-ACADEMICO: y para un docente, solo los de los cursos que da hoy.
        ...(alcance
          ? {
              OR: [
                { cursoId: null },
                alcance.cursoIds
                  ? { cursoId: { in: alcance.cursoIds } }
                  : { curso: { grupoId: { in: alcance.grupoIds } } },
              ],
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
