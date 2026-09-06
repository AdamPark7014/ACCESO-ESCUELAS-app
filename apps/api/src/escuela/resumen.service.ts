import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { DocentesService } from './docentes.service';
import { ventanaDeHoy } from './dominio/zona-escolar';

export type ResumenTenant = {
  alumnos: number;
  tutores: number;
  cargosPendientes: number;
  marcajesHoy: number;
};

@Injectable()
export class ResumenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
  ) {}

  async obtener(tenantId: string, quien: UsuarioActual): Promise<ResumenTenant> {
    const alcance = await this.alcance(tenantId, quien);
    // «Hoy» es el día del colegio, no el de Greenwich: a las 7 de la noche
    // el UTC ya cambió de fecha y el panel enseñaba cero marcajes.
    const { inicio, fin } = ventanaDeHoy();

    if (alcance.alumnoIds && alcance.alumnoIds.length === 0) {
      const tutores = alcance.familiaId
        ? await this.prisma.tutor.count({
            where: { tenantId, familiaId: alcance.familiaId },
          })
        : 0;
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
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) {
        return { alumnoIds: [] as string[], familiaId: null as string | null };
      }
      const alumnos = await this.prisma.alumno.findMany({
        where: { tenantId, grupoId: { in: grupoIds }, activo: true },
        select: { id: true },
      });
      return {
        alumnoIds: alumnos.map((a) => a.id),
        familiaId: null as string | null,
      };
    }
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
