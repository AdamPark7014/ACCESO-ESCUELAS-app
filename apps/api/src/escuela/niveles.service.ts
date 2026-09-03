import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HctService } from '../hikvision/services/hct.service';

type NivelHct = { accessLevelId: string; name?: string; doorCount?: number };

/**
 * Espejo local de niveles HCT + asignación a alumnos.
 * HCT es la fuente de verdad; Prisma solo cachea IDs/nombres y vínculos.
 */
@Injectable()
export class NivelesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  /** POST /api/hccgw/acspm/v1/accesslevel/list */
  async listarHct(pageNum = 1, pageSize = 100): Promise<NivelHct[]> {
    const data = (await this.hct.api.nivelesDeAcceso(pageNum, pageSize)) as {
      accessLevelList?: NivelHct[];
      accessLevelResponse?: { accessLevelList?: NivelHct[] };
    };
    return (
      data?.accessLevelResponse?.accessLevelList ??
      data?.accessLevelList ??
      []
    );
  }

  listarLocales(tenantId: string) {
    return this.prisma.nivelAccesoLocal.findMany({
      where: { tenantId },
      include: { asignaciones: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /** Trae niveles de HCT y hace upsert en NivelAccesoLocal. */
  async espejar(tenantId: string) {
    const niveles = await this.listarHct();
    let upserts = 0;
    for (const n of niveles) {
      if (!n.accessLevelId) continue;
      await this.prisma.nivelAccesoLocal.upsert({
        where: {
          tenantId_hctAccessLevelId: {
            tenantId,
            hctAccessLevelId: n.accessLevelId,
          },
        },
        create: {
          tenantId,
          hctAccessLevelId: n.accessLevelId,
          nombre: n.name ?? n.accessLevelId,
        },
        update: { nombre: n.name ?? n.accessLevelId },
      });
      upserts++;
    }
    return { upserts, locales: await this.listarLocales(tenantId) };
  }

  /**
   * POST /api/hccgw/acspm/v1/accesslevel/person/add
   * Payload README: { personList: [{ personId, accessLevelIdList }] }
   */
  async asignarAlumno(tenantId: string, alumnoId: string, hctAccessLevelId: string) {
    const alumno = await this.alumnoConPersona(tenantId, alumnoId);
    await this.hct.api.asignarNivelAPersona({
      personList: [
        {
          personId: alumno.persona.hctPersonId,
          accessLevelIdList: [hctAccessLevelId],
        },
      ],
    });

    const nivel = await this.asegurarNivelLocal(tenantId, hctAccessLevelId);
    return this.prisma.nivelAccesoAsignacion.upsert({
      where: {
        alumnoId_nivelId: { alumnoId, nivelId: nivel.id },
      },
      create: { alumnoId, nivelId: nivel.id },
      update: {},
      include: { nivel: true },
    });
  }

  /**
   * POST /api/hccgw/acspm/v1/accesslevel/person/delete
   * Payload README: { personList: [{ personId, accessLevelIdList, deleteAll }] }
   */
  async quitarAlumno(tenantId: string, alumnoId: string, hctAccessLevelId: string) {
    const alumno = await this.alumnoConPersona(tenantId, alumnoId);
    await this.hct.api.quitarNivelAPersona({
      personList: [
        {
          personId: alumno.persona.hctPersonId,
          accessLevelIdList: [hctAccessLevelId],
          deleteAll: false,
        },
      ],
    });

    const nivel = await this.prisma.nivelAccesoLocal.findUnique({
      where: {
        tenantId_hctAccessLevelId: { tenantId, hctAccessLevelId },
      },
    });
    if (!nivel) return { ok: true as const, borrado: 0 };

    const res = await this.prisma.nivelAccesoAsignacion.deleteMany({
      where: { alumnoId, nivelId: nivel.id },
    });
    return { ok: true as const, borrado: res.count };
  }

  private async alumnoConPersona(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      include: { persona: true },
    });
    if (!alumno?.persona?.hctPersonId) {
      throw new NotFoundException('Alumno sin persona HCT');
    }
    return alumno;
  }

  private async asegurarNivelLocal(tenantId: string, hctAccessLevelId: string) {
    const existente = await this.prisma.nivelAccesoLocal.findUnique({
      where: { tenantId_hctAccessLevelId: { tenantId, hctAccessLevelId } },
    });
    if (existente) return existente;

    // Si aún no se espejó, crear con el id como nombre; espejar corregirá el nombre.
    return this.prisma.nivelAccesoLocal.create({
      data: {
        tenantId,
        hctAccessLevelId,
        nombre: hctAccessLevelId,
      },
    });
  }
}
