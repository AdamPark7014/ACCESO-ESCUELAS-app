import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface MateriaPlanDto {
  materiaId?: string;
  semestre?: number;
  creditos?: number;
  horasSemana?: number | null;
  obligatoria?: boolean;
  /** materiaId de las materias que pide antes. */
  prerrequisitos?: string[];
}

const entero = (v: unknown, campo: string, min: number, max: number) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException(`${campo} va de ${min} a ${max}.`);
  return n;
};

/**
 * Bloque 5: planes de estudio de cada carrera (qué materias, en qué semestre, con cuántos créditos y qué piden
 * antes), el plan de cada alumno y su acta (calificación final y si acreditó), que es de donde salen los
 * prerrequisitos aprobados.
 */
@Injectable()
export class PlanesEstudioService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(tenantId: string) {
    const planes = await this.prisma.planEstudios.findMany({
      where: { tenantId },
      orderBy: [{ vigente: 'desc' }, { clave: 'asc' }],
      select: {
        id: true,
        clave: true,
        nombre: true,
        vigente: true,
        programa: { select: { id: true, clave: true, nombre: true } },
        materias: { select: { creditos: true, semestre: true } },
        _count: { select: { alumnos: true } },
      },
    });
    return planes.map(({ materias, _count, ...p }) => ({
      ...p,
      materias: materias.length,
      creditos: materias.reduce((s, m) => s + m.creditos, 0),
      semestres: materias.reduce((s, m) => Math.max(s, m.semestre), 0),
      alumnos: _count.alumnos,
    }));
  }

  async detalle(tenantId: string, id: string) {
    const plan = await this.prisma.planEstudios.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        clave: true,
        nombre: true,
        vigente: true,
        programa: { select: { id: true, clave: true, nombre: true } },
        materias: {
          orderBy: [{ semestre: 'asc' }],
          select: {
            id: true,
            semestre: true,
            creditos: true,
            horasSemana: true,
            obligatoria: true,
            materia: { select: { id: true, nombre: true, clave: true } },
            prerrequisitos: { select: { requiere: { select: { id: true, nombre: true, clave: true } } } },
          },
        },
      },
    });
    if (!plan) throw new NotFoundException('Plan de estudios no encontrado');
    return {
      ...plan,
      materias: plan.materias
        .map((m) => ({ ...m, prerrequisitos: m.prerrequisitos.map((p) => p.requiere) }))
        .sort((a, b) => a.semestre - b.semestre || a.materia.nombre.localeCompare(b.materia.nombre)),
    };
  }

  async crear(tenantId: string, dto: { programaId?: string; clave?: string; nombre?: string }) {
    const programa = await this.prisma.programaAcademico.findFirst({
      where: { id: String(dto.programaId ?? ''), tenantId },
      select: { id: true },
    });
    if (!programa) throw new NotFoundException('Elige la carrera.');
    const clave = String(dto.clave ?? '').trim().toUpperCase();
    const nombre = String(dto.nombre ?? '').trim();
    if (!/^[A-Z0-9-]{2,16}$/.test(clave)) throw new BadRequestException('La clave va de 2 a 16 letras, números o guiones (ej. ISC-2024).');
    if (nombre.length < 3 || nombre.length > 120) throw new BadRequestException('El nombre va de 3 a 120 letras.');
    if (await this.prisma.planEstudios.findFirst({ where: { tenantId, clave }, select: { id: true } })) {
      throw new ConflictException(`Ya hay un plan con la clave ${clave}.`);
    }
    return this.prisma.planEstudios.create({ data: { tenantId, programaId: programa.id, clave, nombre } });
  }

  async editar(tenantId: string, id: string, dto: { nombre?: string; vigente?: boolean }) {
    const plan = await this.prisma.planEstudios.findFirst({ where: { id, tenantId } });
    if (!plan) throw new NotFoundException('Plan de estudios no encontrado');
    const nombre = dto.nombre === undefined ? plan.nombre : String(dto.nombre).trim();
    if (nombre.length < 3 || nombre.length > 120) throw new BadRequestException('El nombre va de 3 a 120 letras.');
    return this.prisma.planEstudios.update({
      where: { id },
      data: { nombre, ...(typeof dto.vigente === 'boolean' ? { vigente: dto.vigente } : {}) },
    });
  }

  /** Agrega o actualiza una materia del plan con sus prerrequisitos (que tienen que estar en el mismo plan, antes). */
  async guardarMateria(tenantId: string, planId: string, dto: MateriaPlanDto) {
    const plan = await this.prisma.planEstudios.findFirst({ where: { id: planId, tenantId }, select: { id: true } });
    if (!plan) throw new NotFoundException('Plan de estudios no encontrado');
    const materia = await this.prisma.materia.findFirst({
      where: { id: String(dto.materiaId ?? ''), tenantId },
      select: { id: true },
    });
    if (!materia) throw new NotFoundException('Materia no encontrada');
    const semestre = entero(dto.semestre, 'El semestre', 1, 14);
    const creditos = entero(dto.creditos, 'Los créditos', 0, 30);
    const horasSemana = dto.horasSemana == null ? null : entero(dto.horasSemana, 'Las horas por semana', 1, 40);
    const prerrequisitos = [...new Set(dto.prerrequisitos ?? [])];
    if (prerrequisitos.includes(materia.id)) throw new BadRequestException('Una materia no puede pedirse a sí misma.');
    if (prerrequisitos.length) {
      const enPlan = await this.prisma.materiaDelPlan.findMany({
        where: { planId, materiaId: { in: prerrequisitos } },
        select: { materiaId: true, semestre: true },
      });
      if (enPlan.length !== prerrequisitos.length) {
        throw new BadRequestException('Los prerrequisitos tienen que ser materias de este mismo plan.');
      }
      if (enPlan.some((p) => p.semestre >= semestre)) {
        throw new BadRequestException('Un prerrequisito va en un semestre anterior al de la materia.');
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const fila = await tx.materiaDelPlan.upsert({
        where: { planId_materiaId: { planId, materiaId: materia.id } },
        create: { tenantId, planId, materiaId: materia.id, semestre, creditos, horasSemana, obligatoria: dto.obligatoria ?? true },
        update: { semestre, creditos, horasSemana, ...(typeof dto.obligatoria === 'boolean' ? { obligatoria: dto.obligatoria } : {}) },
      });
      await tx.prerrequisitoMateria.deleteMany({ where: { materiaDelPlanId: fila.id } });
      if (prerrequisitos.length) {
        await tx.prerrequisitoMateria.createMany({
          data: prerrequisitos.map((requiereMateriaId) => ({ materiaDelPlanId: fila.id, requiereMateriaId })),
        });
      }
      return fila;
    });
  }

  async quitarMateria(tenantId: string, planId: string, materiaId: string) {
    const fila = await this.prisma.materiaDelPlan.findFirst({ where: { tenantId, planId, materiaId }, select: { id: true } });
    if (!fila) throw new NotFoundException('La materia no está en el plan');
    const laPiden = await this.prisma.prerrequisitoMateria.count({
      where: { requiereMateriaId: materiaId, materiaDelPlan: { planId } },
    });
    if (laPiden) throw new BadRequestException('Otras materias del plan la piden como prerrequisito: quítasela primero.');
    await this.prisma.materiaDelPlan.delete({ where: { id: fila.id } });
    return { quitada: true };
  }

  /** El plan que cursa un alumno (null para quitarlo). Solo universitarios. */
  async asignarAlumno(tenantId: string, alumnoId: string, planId: string | null) {
    const alumno = await this.prisma.alumno.findFirst({ where: { id: alumnoId, tenantId }, select: { id: true, nivel: true } });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    if (planId && alumno.nivel !== 'UNIVERSIDAD') throw new BadRequestException('Solo los universitarios llevan plan de estudios.');
    if (planId && !(await this.prisma.planEstudios.findFirst({ where: { id: planId, tenantId }, select: { id: true } }))) {
      throw new NotFoundException('Plan de estudios no encontrado');
    }
    return this.prisma.alumno.update({ where: { id: alumnoId }, data: { planEstudiosId: planId }, select: { id: true, planEstudiosId: true } });
  }

  /**
   * El acta de una sección: calificación final de cada inscrito y si acreditó (aprueba con 6 o más). De aquí salen
   * los prerrequisitos aprobados en la siguiente inscripción.
   */
  async registrarActa(
    tenantId: string,
    cursoId: string,
    filas: Array<{ alumnoId: string; calificacionFinal: number | null }>,
    minimaAprobatoria = 6,
  ) {
    const curso = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId, periodoId: { not: null } }, select: { id: true } });
    if (!curso) throw new NotFoundException('Sección no encontrada');
    let guardadas = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const f of filas ?? []) {
        const v = f.calificacionFinal == null ? null : Number(f.calificacionFinal);
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > 10)) throw new BadRequestException('La calificación va de 0 a 10.');
        const r = await tx.inscripcionSeccion.updateMany({
          where: { cursoId, alumnoId: f.alumnoId, estado: 'INSCRITO' },
          data: { calificacionFinal: v, acreditada: v === null ? null : v >= minimaAprobatoria },
        });
        guardadas += r.count;
      }
    });
    return { guardadas };
  }
}
