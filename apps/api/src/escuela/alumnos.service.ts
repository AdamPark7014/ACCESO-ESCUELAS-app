import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TipoPersona, type NivelEscolar } from '@prisma/client';

@Injectable()
export class AlumnosService {
  constructor(private readonly prisma: PrismaService) {}

  listar(tenantId: string) {
    return this.prisma.alumno.findMany({
      where: { tenantId },
      include: {
        persona: true,
        grupo: true,
        familia: true,
        tutores: { include: { tutor: true } },
      },
      orderBy: { creadoEn: 'desc' },
    });
  }

  async crear(params: {
    tenantId: string;
    nombre: string;
    hctPersonId: string;
    familiaId: string;
    grupoId?: string;
    nivel: NivelEscolar;
    credencialAlterna?: boolean;
  }) {
    return this.prisma.alumno.create({
      data: {
        tenant: { connect: { id: params.tenantId } },
        familia: { connect: { id: params.familiaId } },
        ...(params.grupoId ? { grupo: { connect: { id: params.grupoId } } } : {}),
        nivel: params.nivel,
        credencialAlterna: params.credencialAlterna ?? params.nivel === 'PREESCOLAR',
        persona: {
          create: {
            tenantId: params.tenantId,
            hctPersonId: params.hctPersonId,
            nombre: params.nombre,
            tipo: TipoPersona.ALUMNO,
          },
        },
      },
      include: { persona: true },
    });
  }
}
