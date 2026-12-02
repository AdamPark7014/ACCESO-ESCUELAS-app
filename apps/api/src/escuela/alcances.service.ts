import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const PAPELES_ALCANCE = ['COORDINADOR_NIVEL', 'TITULAR_GRUPO'] as const;
export type PapelAlcance = (typeof PAPELES_ALCANCE)[number];
const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;
type Nivel = (typeof NIVELES)[number];

/**
 * CUENTAS-F1 — papeles con alcance: coordinador de un nivel y titular de un
 * grupo. Se dan a cuentas DOCENTE (pueden no dar clase) y amplían solo lo que
 * VEN; calificar o publicar sigue exigiendo dar el curso o ser dirección.
 */
@Injectable()
export class AlcancesService {
  constructor(private readonly prisma: PrismaService) {}

  listar(tenantId: string, incluirTerminadas = false) {
    const ahora = new Date();
    return this.prisma.asignacionDeAlcance.findMany({
      where: {
        tenantId,
        ...(incluirTerminadas ? {} : { OR: [{ hasta: null }, { hasta: { gt: ahora } }] }),
      },
      include: {
        usuario: { select: { id: true, nombre: true, email: true, rol: true } },
        grupo: { select: { id: true, nombre: true, nivel: true } },
      },
      orderBy: [{ papel: 'asc' }, { desde: 'asc' }],
    });
  }

  async asignar(
    tenantId: string,
    dto: { usuarioId?: string; papel?: string; nivel?: string; grupoId?: string; hasta?: string },
    creadoPorId: string,
  ) {
    if (!dto.papel || !(PAPELES_ALCANCE as readonly string[]).includes(dto.papel)) {
      throw new BadRequestException('Papel inválido: COORDINADOR_NIVEL o TITULAR_GRUPO.');
    }
    const usuario = await this.prisma.usuario.findFirst({
      where: { id: dto.usuarioId ?? '', tenantId, activo: true },
      select: { id: true, rol: true },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado en este plantel.');
    if (usuario.rol !== 'DOCENTE') {
      throw new BadRequestException(
        'Los papeles con alcance se dan a cuentas de docente; dirección ya ve todo el plantel.',
      );
    }

    let nivel: Nivel | null = null;
    let grupoId: string | null = null;
    if (dto.papel === 'COORDINADOR_NIVEL') {
      if (!dto.nivel || !(NIVELES as readonly string[]).includes(dto.nivel)) {
        throw new BadRequestException('Indica el nivel que coordina.');
      }
      nivel = dto.nivel as Nivel;
    } else {
      const grupo = await this.prisma.grupoEscolar.findFirst({
        where: { id: dto.grupoId ?? '', tenantId },
        select: { id: true },
      });
      if (!grupo) throw new NotFoundException('Grupo no encontrado en este plantel.');
      grupoId = grupo.id;
    }

    const hasta = dto.hasta ? new Date(dto.hasta) : null;
    if (hasta && (Number.isNaN(hasta.getTime()) || hasta.getTime() <= Date.now())) {
      throw new BadRequestException('La fecha de fin tiene que ser futura.');
    }

    return this.prisma.asignacionDeAlcance.create({
      data: {
        tenantId,
        usuarioId: usuario.id,
        papel: dto.papel as PapelAlcance,
        nivel,
        grupoId,
        hasta,
        creadoPorId,
      },
    });
  }

  /** Terminar, no borrar: el historial de quién coordinó qué se conserva. */
  async terminar(tenantId: string, id: string) {
    const a = await this.prisma.asignacionDeAlcance.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!a) throw new NotFoundException('Asignación no encontrada.');
    return this.prisma.asignacionDeAlcance.update({ where: { id }, data: { hasta: new Date() } });
  }
}
