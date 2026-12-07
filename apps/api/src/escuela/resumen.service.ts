import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import type { Prisma } from '@prisma/client';
import { alcanceParaListar, dondeAlumno } from './alcance-direccion';
import { DocentesService } from './docentes.service';
import { ventanaDeHoy } from './dominio/zona-escolar';

export type ResumenTenant = {
  alumnos: number;
  tutores: number;
  cargosPendientes: number;
  marcajesHoy: number;
  /**
   * Solo para quien ve el plantel entero (bloque 4): alumnos que la escuela contrató y si los activos ya los
   * rebasan. Es un aviso: no bloquea nada (la decisión de qué hacer la lleva el coordinador con Adam).
   */
  alumnosContratados?: number | null;
  excedeContratados?: boolean;
};

@Injectable()
export class ResumenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
  ) {}

  /**
   * `soloMios` (A-21): al DOCENTE le cuenta los alumnos de los grupos donde da
   * clase hoy, no también los de los grupos que ve por titular o coordinación.
   * El panel de entrada lo pide para que «de N alumnos» sea de SUS alumnos.
   */
  async obtener(
    tenantId: string,
    quien: UsuarioActual,
    opciones: { soloMios?: boolean } = {},
  ): Promise<ResumenTenant> {
    const alcance = await this.alcance(tenantId, quien, opciones.soloMios === true);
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

    // B-20: «Alumnos» cuenta a quienes están inscritos. Los dados de baja no son
    // alumnos del plantel hoy, y contarlos hacía que el panel dijera 300 donde
    // el padrón dice 293 activos.
    const alumnoWhere = alcance.alumnoIds
      ? { tenantId, activo: true, id: { in: alcance.alumnoIds } }
      : { tenantId, activo: true };
    const tutorWhere: Prisma.TutorWhereInput = alcance.familiaId
      ? { tenantId, familiaId: alcance.familiaId }
      : alcance.donde
        ? // Dirección con nivel o carrera: los adultos de las familias con algún hijo dentro.
          { tenantId, familia: { alumnos: { some: alcance.donde } } }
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

    if (alcance.alumnoIds === null && quien.rol !== 'TUTOR') {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { alumnosContratados: true },
      });
      const contratados = tenant?.alumnosContratados ?? null;
      return {
        alumnos,
        tutores,
        cargosPendientes,
        marcajesHoy,
        alumnosContratados: contratados,
        excedeContratados: contratados !== null && alumnos > contratados,
      };
    }
    return { alumnos, tutores, cargosPendientes, marcajesHoy };
  }

  private async alcance(tenantId: string, quien: UsuarioActual, soloMios: boolean) {
    if (quien.rol === 'DOCENTE') {
      const grupoIds = soloMios
        ? await this.docentes.grupoIdsQueDa(tenantId, quien.id)
        : await this.docentes.grupoIdsVigentes(tenantId, quien.id);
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
      // Dirección con nivel o carrera (05-12-2026, a): solo cuenta lo suyo.
      const dir = await alcanceParaListar(this.prisma, tenantId, quien);
      if (dir.tipo !== 'TODO') {
        const donde = dondeAlumno(dir);
        const alumnos = await this.prisma.alumno.findMany({
          where: { tenantId, activo: true, ...donde },
          select: { id: true },
        });
        return {
          alumnoIds: alumnos.map((a) => a.id),
          familiaId: null as string | null,
          donde,
        };
      }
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
