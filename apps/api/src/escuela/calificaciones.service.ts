import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { armarSnapshot } from './dominio/boleta';

const ROLES_STAFF = new Set(['ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN', 'OPERADOR']);
const ROLES_PUBLICAR = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
const ROLES_UPSERT_LIBRE = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

@Injectable()
export class CalificacionesService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(
    tenantId: string,
    quien: UsuarioActual,
    datos: {
      alumnoId: string;
      cursoId: string;
      periodo: string;
      valor: number;
      comentario?: string;
    },
  ) {
    const curso = await this.prisma.curso.findFirst({
      where: { id: datos.cursoId, tenantId },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');

    if (!ROLES_UPSERT_LIBRE.has(quien.rol)) {
      if (quien.rol !== 'DOCENTE' || curso.docenteUsuarioId !== quien.id) {
        throw new ForbiddenException(
          'Solo el docente del curso o un administrador pueden capturar calificaciones',
        );
      }
    }

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: datos.alumnoId, tenantId },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    return this.prisma.calificacion.upsert({
      where: {
        alumnoId_cursoId_periodo: {
          alumnoId: datos.alumnoId,
          cursoId: datos.cursoId,
          periodo: datos.periodo,
        },
      },
      update: {
        valor: datos.valor,
        comentario: datos.comentario ?? '',
      },
      create: {
        tenantId,
        alumnoId: datos.alumnoId,
        cursoId: datos.cursoId,
        periodo: datos.periodo,
        valor: datos.valor,
        comentario: datos.comentario ?? '',
      },
      include: { curso: true },
    });
  }

  async listarPorAlumno(tenantId: string, alumnoId: string, quien: UsuarioActual) {
    await this.exigirLecturaAlumno(tenantId, alumnoId, quien);
    return this.prisma.calificacion.findMany({
      where: { tenantId, alumnoId },
      include: { curso: true },
      orderBy: [{ periodo: 'asc' }, { curso: { nombre: 'asc' } }],
    });
  }

  async listarBoletas(
    tenantId: string,
    quien: UsuarioActual,
    alumnoId?: string,
  ) {
    if (quien.rol === 'TUTOR') {
      const alumnoIds = await this.idsAlumnosDelTutor(quien.id);
      if (alumnoId && !alumnoIds.includes(alumnoId)) {
        throw new ForbiddenException('No puedes ver boletas de este alumno');
      }
      return this.prisma.boleta.findMany({
        where: {
          tenantId,
          publicada: true,
          alumnoId: alumnoId ?? { in: alumnoIds },
        },
        include: {
          alumno: { include: { persona: true } },
          ciclo: true,
        },
        orderBy: { publicadaEn: 'desc' },
      });
    }

    if (!ROLES_STAFF.has(quien.rol)) {
      throw new ForbiddenException('Sin permiso para ver boletas');
    }

    return this.prisma.boleta.findMany({
      where: {
        tenantId,
        ...(alumnoId ? { alumnoId } : {}),
      },
      include: {
        alumno: { include: { persona: true } },
        ciclo: true,
      },
      orderBy: [{ periodo: 'asc' }, { alumnoId: 'asc' }],
    });
  }

  /**
   * Congela calificaciones del periodo en Boleta.snapshot y marca publicada.
   * No afirma certificación ni formato oficial SEP.
   */
  async publicarBoleta(tenantId: string, cicloId: string, periodo: string, quien: UsuarioActual) {
    if (!ROLES_PUBLICAR.has(quien.rol)) {
      throw new ForbiddenException('Solo dirección o administración puede publicar boletas');
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: { id: cicloId, tenantId },
    });
    if (!ciclo) throw new NotFoundException('Ciclo escolar no encontrado');

    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, grupo: { cicloId } },
      select: { id: true },
    });

    const ahora = new Date();
    const publicadas = [];

    for (const alumno of alumnos) {
      const califs = await this.prisma.calificacion.findMany({
        where: { tenantId, alumnoId: alumno.id, periodo },
        include: { curso: true },
      });

      const snapshot = armarSnapshot(
        califs.map((c) => ({
          cursoId: c.cursoId,
          cursoNombre: c.curso.nombre,
          valor: c.valor,
          comentario: c.comentario,
        })),
      ) as unknown as Prisma.InputJsonValue;

      const boleta = await this.prisma.boleta.upsert({
        where: {
          alumnoId_cicloId_periodo: {
            alumnoId: alumno.id,
            cicloId,
            periodo,
          },
        },
        update: {
          publicada: true,
          publicadaEn: ahora,
          snapshot,
        },
        create: {
          tenantId,
          alumnoId: alumno.id,
          cicloId,
          periodo,
          publicada: true,
          publicadaEn: ahora,
          snapshot,
        },
        include: {
          alumno: { include: { persona: true } },
        },
      });
      publicadas.push(boleta);
    }

    return { periodo, cicloId, total: publicadas.length, boletas: publicadas };
  }

  private async exigirLecturaAlumno(
    tenantId: string,
    alumnoId: string,
    quien: UsuarioActual,
  ) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    if (quien.rol === 'TUTOR') {
      const ids = await this.idsAlumnosDelTutor(quien.id);
      if (!ids.includes(alumnoId)) {
        throw new ForbiddenException('Solo puedes ver calificaciones de tus hijos');
      }
      return;
    }

    if (!ROLES_STAFF.has(quien.rol)) {
      throw new ForbiddenException('Sin permiso para ver calificaciones');
    }
  }

  private async idsAlumnosDelTutor(usuarioId: string): Promise<string[]> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { tutorId: true },
    });
    if (!usuario?.tutorId) return [];

    const relaciones = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId: usuario.tutorId },
      select: { alumnoId: true },
    });
    return relaciones.map((r) => r.alumnoId);
  }
}
