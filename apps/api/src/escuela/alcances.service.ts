import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const PAPELES_ALCANCE = [
  'COORDINADOR_NIVEL',
  'TITULAR_GRUPO',
  'COORDINADOR_PROGRAMA',
] as const;
export type PapelAlcance = (typeof PAPELES_ALCANCE)[number];
const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;
type Nivel = (typeof NIVELES)[number];

/**
 * CUENTAS-F1 — papeles con alcance: coordinador de un nivel y titular de un
 * grupo. Se dan a cuentas DOCENTE (pueden no dar clase) y amplían solo lo que
 * VEN; calificar o publicar sigue exigiendo dar el curso o ser dirección.
 * Única escritura: el TITULAR puede pasar lista a su grupo (asistencia manual).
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
    dto: {
      usuarioId?: string;
      papel?: string;
      nivel?: string;
      grupoId?: string;
      programaId?: string;
      hasta?: string;
    },
    creadoPorId: string,
  ) {
    dto = {
      usuarioId: dto.usuarioId == null ? undefined : String(dto.usuarioId),
      papel: dto.papel == null ? undefined : String(dto.papel),
      nivel: dto.nivel == null ? undefined : String(dto.nivel),
      grupoId: dto.grupoId == null ? undefined : String(dto.grupoId),
      programaId: dto.programaId == null ? undefined : String(dto.programaId),
      hasta: dto.hasta == null ? undefined : String(dto.hasta),
    };
    if (!dto.papel || !(PAPELES_ALCANCE as readonly string[]).includes(dto.papel)) {
      throw new BadRequestException(
        'Papel inválido: COORDINADOR_NIVEL, TITULAR_GRUPO o COORDINADOR_PROGRAMA.',
      );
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
    let programaId: string | null = null;
    if (dto.papel === 'COORDINADOR_PROGRAMA') {
      const programa = await this.prisma.programaAcademico.findFirst({
        where: { id: dto.programaId ?? '', tenantId, activo: true },
        select: { id: true },
      });
      if (!programa) throw new NotFoundException('Carrera no encontrada en este plantel.');
      programaId = programa.id;
    } else if (dto.papel === 'COORDINADOR_NIVEL') {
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
        programaId,
        hasta,
        creadoPorId,
      },
    });
  }

  /** Terminar, no borrar: el historial de quién coordinó qué se conserva. */
  async terminar(tenantId: string, id: string) {
    const a = await this.prisma.asignacionDeAlcance.findFirst({
      where: { id, tenantId },
    });
    if (!a) throw new NotFoundException('Asignación no encontrada.');
    // Una ya terminada se deja como está: reescribir `hasta` falsearía el historial.
    if (a.hasta && a.hasta.getTime() <= Date.now()) return a;
    return this.prisma.asignacionDeAlcance.update({ where: { id }, data: { hasta: new Date() } });
  }
}
