import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { preguntaDeEntrada, type PreguntaEntrada } from './cuestionarios.service';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';

const DIFICULTADES = ['FACIL', 'MEDIA', 'DIFICIL'] as const;
type Dificultad = (typeof DIFICULTADES)[number];

/**
 * Bancos de preguntas (exámenes, fase 1). Un banco es de quien lo hizo; si
 * lo comparte, lo pueden usar en sus sorteos los demás docentes del plantel,
 * pero solo el autor lo cambia. Las preguntas que ya le tocaron a un alumno
 * están congeladas en su intento: editar el banco no cambia su calificación.
 */
@Injectable()
export class BancosPreguntasService {
  constructor(private readonly prisma: PrismaService) {}

  private nombre(v: unknown) {
    const n = sanearCuerpoNotificacion(String(v ?? '')).trim().slice(0, 120);
    if (!n) throw new BadRequestException('El banco necesita nombre.');
    return n;
  }

  private async materiaDelPlantel(tenantId: string, materiaId: unknown) {
    if (materiaId === undefined || materiaId === null || materiaId === '') return null;
    const m = await this.prisma.materia.findFirst({
      where: { id: String(materiaId), tenantId },
      select: { id: true },
    });
    if (!m) throw new BadRequestException('Esa materia no es de este plantel.');
    return m.id;
  }

  /** El banco, si quien pregunta lo puede ver (suyo o compartido). */
  private async visible(tenantId: string, quien: UsuarioActual, bancoId: string) {
    const b = await this.prisma.bancoPreguntas.findFirst({ where: { id: bancoId, tenantId } });
    if (!b || (b.autorUsuarioId !== quien.id && !b.compartido)) {
      throw new NotFoundException('Banco no encontrado.');
    }
    return b;
  }

  private async propio(tenantId: string, quien: UsuarioActual, bancoId: string) {
    const b = await this.visible(tenantId, quien, bancoId);
    if (b.autorUsuarioId !== quien.id) {
      throw new ForbiddenException('Solo quien hizo el banco lo cambia.');
    }
    return b;
  }

  async listar(tenantId: string, quien: UsuarioActual) {
    const bancos = await this.prisma.bancoPreguntas.findMany({
      where: { tenantId, OR: [{ autorUsuarioId: quien.id }, { compartido: true }] },
      orderBy: [{ actualizadoEn: 'desc' }],
      take: 200,
      include: { _count: { select: { preguntas: true } } },
    });
    return bancos.map((b) => ({
      id: b.id,
      nombre: b.nombre,
      materiaId: b.materiaId,
      compartido: b.compartido,
      mio: b.autorUsuarioId === quien.id,
      preguntas: b._count.preguntas,
      actualizadoEn: b.actualizadoEn,
    }));
  }

  async crear(
    tenantId: string,
    quien: UsuarioActual,
    dto: { nombre?: string; materiaId?: string | null; compartido?: boolean },
  ) {
    return this.prisma.bancoPreguntas.create({
      data: {
        tenantId,
        nombre: this.nombre(dto?.nombre),
        materiaId: await this.materiaDelPlantel(tenantId, dto?.materiaId),
        autorUsuarioId: quien.id,
        compartido: dto?.compartido === true,
      },
    });
  }

  async cambiar(
    tenantId: string,
    quien: UsuarioActual,
    bancoId: string,
    dto: { nombre?: string; materiaId?: string | null; compartido?: boolean },
  ) {
    await this.propio(tenantId, quien, bancoId);
    return this.prisma.bancoPreguntas.update({
      where: { id: bancoId },
      data: {
        ...(dto?.nombre !== undefined ? { nombre: this.nombre(dto.nombre) } : {}),
        ...(dto?.materiaId !== undefined
          ? { materiaId: await this.materiaDelPlantel(tenantId, dto.materiaId) }
          : {}),
        ...(typeof dto?.compartido === 'boolean' ? { compartido: dto.compartido } : {}),
      },
    });
  }

  async borrar(tenantId: string, quien: UsuarioActual, bancoId: string) {
    await this.propio(tenantId, quien, bancoId);
    const usos = await this.prisma.reglaSorteo.count({ where: { bancoId } });
    if (usos > 0) {
      throw new ConflictException('Hay exámenes que sortean de este banco: quítalo de ellos primero.');
    }
    await this.prisma.bancoPreguntas.delete({ where: { id: bancoId } });
    return { borrado: true };
  }

  /** El banco con sus preguntas y respuestas correctas (solo docentes). */
  async ver(tenantId: string, quien: UsuarioActual, bancoId: string) {
    const b = await this.visible(tenantId, quien, bancoId);
    const preguntas = await this.prisma.preguntaBanco.findMany({
      where: { bancoId },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
    });
    return {
      id: b.id,
      nombre: b.nombre,
      materiaId: b.materiaId,
      compartido: b.compartido,
      mio: b.autorUsuarioId === quien.id,
      preguntas,
    };
  }

  async agregarPregunta(
    tenantId: string,
    quien: UsuarioActual,
    bancoId: string,
    dto: PreguntaEntrada & { tema?: string | null; dificultad?: string },
  ) {
    await this.propio(tenantId, quien, bancoId);
    const total = await this.prisma.preguntaBanco.count({ where: { bancoId } });
    if (total >= 2000) throw new BadRequestException('Un banco guarda hasta 2,000 preguntas.');
    const p = preguntaDeEntrada(dto ?? {});
    const dificultad = (dto?.dificultad ?? 'MEDIA') as Dificultad;
    if (!DIFICULTADES.includes(dificultad)) {
      throw new BadRequestException('Dificultad: FACIL, MEDIA o DIFICIL.');
    }
    const tema = dto?.tema ? sanearCuerpoNotificacion(String(dto.tema)).trim().slice(0, 80) || null : null;
    const [creada] = await this.prisma.$transaction([
      this.prisma.preguntaBanco.create({
        data: {
          bancoId,
          tipo: p.tipo,
          enunciado: p.enunciado,
          puntos: p.puntos,
          opciones: (p.opciones ?? undefined) as never,
          correcta: p.correcta as never,
          tema,
          dificultad,
        },
      }),
      // Que el banco suba en «recientes».
      this.prisma.bancoPreguntas.update({ where: { id: bancoId }, data: { actualizadoEn: new Date() } }),
    ]);
    return creada;
  }

  async borrarPregunta(tenantId: string, quien: UsuarioActual, bancoId: string, preguntaId: string) {
    await this.propio(tenantId, quien, bancoId);
    const r = await this.prisma.preguntaBanco.deleteMany({ where: { id: preguntaId, bancoId } });
    if (r.count === 0) throw new NotFoundException('Pregunta no encontrada en este banco.');
    return { borrada: true };
  }
}
