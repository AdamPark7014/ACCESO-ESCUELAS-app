import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';

export type ResumenTenant = {
  alumnos: number;
  tutores: number;
  cargosPendientes: number;
  marcajesHoy: number;
};

@Injectable()
export class ResumenService {
  constructor(private readonly prisma: PrismaService) {}

  async obtener(tenantId: string, quien: UsuarioActual): Promise<ResumenTenant> {
    const alcance = await this.alcance(tenantId, quien);
    const { inicio, fin } = ventanaHoyUtc();

    if (alcance.alumnoIds && alcance.alumnoIds.length === 0) {
      const tutores = await this.prisma.tutor.count({
        where: { tenantId, familiaId: alcance.familiaId! },
      });
      return { alumnos: 0, tutores, cargosPendientes: 0, marcajesHoy: 0 };
    }

    const alumnoWhere = alcance.alumnoIds
      ? { tenantId, id: { in: alcance.alumnoIds } }
      : { tenantId };
    const tutorWhere = alcance.familiaId
      ? { tenantId, familiaId: alcance.familiaId }
      : { tenantId };
    const cargoWhere = alcance.alumnoIds
      ? { tenantId, estado: 'PENDIENTE' as const, alumnoId: { in: alcance.alumnoIds } }
      : { tenantId, estado: 'PENDIENTE' as const };
    const marcajeWhere = alcance.alumnoIds
      ? {
          tenantId,
          ocurrioEn: { gte: inicio, lt: fin },
          alumnoId: { in: alcance.alumnoIds },
        }
      : { tenantId, ocurrioEn: { gte: inicio, lt: fin } };

    const [alumnos, tutores, cargosPendientes, marcajesHoy] = await Promise.all([
      this.prisma.alumno.count({ where: alumnoWhere }),
      this.prisma.tutor.count({ where: tutorWhere }),
      this.prisma.cargoPlataforma.count({ where: cargoWhere }),
      this.prisma.asistenciaMarcaje.count({ where: marcajeWhere }),
    ]);

    return { alumnos, tutores, cargosPendientes, marcajesHoy };
  }

  private async alcance(tenantId: string, quien: UsuarioActual) {
    if (quien.rol !== 'TUTOR') {
      return { alumnoIds: null as string[] | null, familiaId: null as string | null };
    }
    if (!quien.tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    const tutor = await this.prisma.tutor.findFirst({
      where: { id: quien.tutorId, tenantId },
    });
    if (!tutor) {
      throw new ForbiddenException('No tienes acceso a ese tenant');
    }
    const relaciones = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId: quien.tutorId },
      select: { alumnoId: true },
    });
    return {
      alumnoIds: relaciones.map((r) => r.alumnoId),
      familiaId: tutor.familiaId,
    };
  }
}

export function ventanaHoyUtc(ahora = new Date()) {
  const inicio = new Date(
    Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()),
  );
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
  return { inicio, fin };
}
