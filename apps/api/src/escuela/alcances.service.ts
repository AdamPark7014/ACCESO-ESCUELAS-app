import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AlcanceDireccion } from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceDeLaDireccion } from './alcance-direccion';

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
 *
 * Decisión de Adam, 05-12-2026 (a): también se dan a cuentas DIRECTOR
 * (`COORDINADOR_NIVEL` o `COORDINADOR_PROGRAMA`) y **son lo que recorta a esa
 * dirección** a su nivel o carrera. Solo administración y rectoría las dan: una
 * dirección con alcance no puede ampliarse el suyo ni tocar el de otra, y a un
 * docente solo le da papeles dentro de lo que ella ve.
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
        programa: { select: { id: true, nombre: true, clave: true } },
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
    quien?: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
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
    // Quien pide: una dirección con alcance solo da lo que ella misma ve.
    const alcanceActor: AlcanceDireccion = quien
      ? await alcanceDeLaDireccion(this.prisma, tenantId, quien)
      : { tipo: 'TODO' };
    if (usuario.rol === 'DIRECTOR') {
      if (dto.papel === 'TITULAR_GRUPO') {
        throw new BadRequestException(
          'A una dirección se le asigna un nivel o una carrera, no un grupo.',
        );
      }
      exigirQuienFijaElAlcanceDeUnaDireccion(quien);
      if (alcanceActor.tipo !== 'TODO') {
        throw new ForbiddenException(
          'Solo administración o rectoría asignan el nivel o la carrera de una dirección.',
        );
      }
    } else if (usuario.rol !== 'DOCENTE') {
      throw new BadRequestException(
        'Los papeles con alcance se dan a cuentas de docente o de dirección; administración y rectoría ya ven todo el plantel.',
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
      if (!dentroDelAlcance(alcanceActor, { programaId })) throw fueraDeTuAlcance();
    } else if (dto.papel === 'COORDINADOR_NIVEL') {
      if (!dto.nivel || !(NIVELES as readonly string[]).includes(dto.nivel)) {
        throw new BadRequestException('Indica el nivel que coordina.');
      }
      nivel = dto.nivel as Nivel;
      if (!dentroDelAlcance(alcanceActor, { nivel })) throw fueraDeTuAlcance();
    } else {
      const grupo = await this.prisma.grupoEscolar.findFirst({
        where: { id: dto.grupoId ?? '', tenantId },
        select: { id: true, nivel: true, programaId: true },
      });
      if (!grupo) throw new NotFoundException('Grupo no encontrado en este plantel.');
      grupoId = grupo.id;
      if (!dentroDelAlcance(alcanceActor, { nivel: grupo.nivel, programaId: grupo.programaId })) {
        throw fueraDeTuAlcance();
      }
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
  async terminar(
    tenantId: string,
    id: string,
    quien?: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  ) {
    const a = await this.prisma.asignacionDeAlcance.findFirst({
      where: { id, tenantId },
      include: {
        usuario: { select: { rol: true } },
        grupo: { select: { nivel: true, programaId: true } },
      },
    });
    if (!a) throw new NotFoundException('Asignación no encontrada.');
    if (quien) {
      if (a.usuario?.rol === 'DIRECTOR') exigirQuienFijaElAlcanceDeUnaDireccion(quien);
      const alcanceActor = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
      // Una dirección con alcance no toca la de otra dirección y solo termina lo de su nivel o carrera.
      if (
        alcanceActor.tipo !== 'TODO' &&
        (a.usuario?.rol === 'DIRECTOR' ||
          !dentroDelAlcance(alcanceActor, {
            nivel: a.nivel ?? a.grupo?.nivel ?? null,
            programaId: a.programaId ?? a.grupo?.programaId ?? null,
          }))
      ) {
        throw fueraDeTuAlcance();
      }
    }
    // Una ya terminada se deja como está: reescribir `hasta` falsearía el historial.
    if (a.hasta && a.hasta.getTime() <= Date.now()) return a;
    return this.prisma.asignacionDeAlcance.update({ where: { id }, data: { hasta: new Date() } });
  }
}

/**
 * El alcance de una DIRECTOR lo fija solo administración o rectoría (decisión a, 05-12-2026; revisión fría).
 * Control escolar y dirección académica entran «como» dirección (rol DIRECTOR + `rolReal`) y no tienen recorte
 * propio, así que sin esta puerta pasaban por administración: se asignaban o quitaban el límite a cualquiera.
 */
function exigirQuienFijaElAlcanceDeUnaDireccion(quien?: Pick<UsuarioActual, 'rol' | 'rolReal'>) {
  if (!quien) return;
  const real = quien.rolReal ?? quien.rol;
  if (real === 'ADMIN' || real === 'SUPER_ADMIN' || real === 'RECTOR') return;
  throw new ForbiddenException(
    'Solo administración o rectoría asignan el nivel o la carrera de una dirección.',
  );
}

function fueraDeTuAlcance() {
  return new ForbiddenException(
    'Ese nivel, carrera o grupo no es de tu dirección. Lo asigna administración o rectoría.',
  );
}

/** ¿Lo que se asigna cae dentro de lo que ve quien lo asigna? `TODO` siempre. */
function dentroDelAlcance(
  alcance: AlcanceDireccion,
  dato: { nivel?: string | null; programaId?: string | null },
): boolean {
  if (alcance.tipo === 'TODO') return true;
  if (alcance.tipo === 'SIN_ASIGNAR') return false;
  return (
    (!!dato.nivel && (alcance.niveles as string[]).includes(dato.nivel)) ||
    (!!dato.programaId && alcance.programaIds.includes(dato.programaId))
  );
}
