import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { HctService } from '../hikvision/services/hct.service';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Sacar de Hik-Connect a quien ya no debe estar ahí.
 *
 * Auditoría 04-12-2026 (crítica 7): la baja de un alumno y la revocación del
 * consentimiento facial solo cambiaban la base local. La persona seguía en
 * Hik-Connect con su rostro y sus niveles de acceso, y el torniquete la dejaba
 * pasar.
 *
 * Solo endpoints de la guía oficial (HikConnect-Team/llms-full.txt):
 *
 * - **Baja** → `POST /api/hccgw/person/v1/persons/delete` (§7.14). Quita a la
 *   persona y con ella su rostro y sus niveles de acceso. Si sale bien, la
 *   `Persona` local queda `activo: false` (su `hctPersonId` se conserva: los
 *   eventos viejos lo citan).
 * - **Revocación del rostro** → la guía NO trae un endpoint para borrar solo la
 *   foto (§7.7 sube una, `photoData` es obligatorio). Borrar a la persona
 *   le quitaría también la credencial y el PIN, así que no se hace: queda en
 *   la cola para que administración quite el rostro a mano en Hik-Connect y lo
 *   marque como hecho.
 *
 * La cola se deriva del estado, no de una tabla: una baja está pendiente
 * mientras su `Persona` siga activa con `hctPersonId`; un rostro, mientras haya
 * fecha de enrolamiento sin consentimiento vigente. Nada se pierde si Hik-Connect
 * está caído o sin credenciales: se reintenta desde la cola.
 */
export type ResultadoRetiro = 'RETIRADO' | 'PENDIENTE' | 'NO_APLICA';
export type TipoRetiro = 'BAJA' | 'ROSTRO';

@Injectable()
export class RetiroHctService {
  private readonly logger = new Logger(RetiroHctService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  /** Tras dar de baja: borra a la persona en Hik-Connect. Nunca lanza; lo que falle queda en la cola. */
  async retirarPorBaja(tenantId: string, alumnoId: string): Promise<ResultadoRetiro> {
    const a = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { activo: true, personaId: true, persona: { select: { hctPersonId: true, activo: true } } },
    });
    if (!a || a.activo || !a.persona?.activo || !a.persona.hctPersonId) return 'NO_APLICA';
    if (!this.hct.configurado) return 'PENDIENTE';
    try {
      await this.hct.api.borrarPersona(a.persona.hctPersonId);
    } catch (e) {
      this.logger.warn(`Baja de ${alumnoId}: Hik-Connect no borró a la persona (${(e as Error).message}); queda en la cola.`);
      return 'PENDIENTE';
    }
    await this.prisma.persona.update({
      where: { id: a.personaId },
      data: { activo: false, rostroEnroladoEn: null, rostroCicloId: null },
    });
    return 'RETIRADO';
  }

  /** La cola visible para administración. */
  async pendientes(tenantId: string, donde?: Prisma.AlumnoWhereInput) {
    const [bajas, rostros] = await Promise.all([
      this.prisma.alumno.findMany({
        where: {
          tenantId,
          activo: false,
          persona: { activo: true, hctPersonId: { not: '' } },
          ...(donde ? { AND: [donde] } : {}),
        },
        select: { id: true, persona: { select: { nombre: true } } },
        orderBy: { persona: { nombre: 'asc' } },
      }),
      this.prisma.alumno.findMany({
        where: {
          tenantId,
          activo: true,
          persona: { consintioBiometricos: false, rostroEnroladoEn: { not: null } },
          ...(donde ? { AND: [donde] } : {}),
        },
        select: { id: true, persona: { select: { nombre: true, rostroEnroladoEn: true } } },
        orderBy: { persona: { nombre: 'asc' } },
      }),
    ]);
    return {
      hikConnectConfigurado: this.hct.configurado,
      total: bajas.length + rostros.length,
      bajas: bajas.map((b) => ({ alumnoId: b.id, nombre: b.persona?.nombre ?? '', accion: 'Borrar a la persona en Hik-Connect' })),
      rostros: rostros.map((r) => ({
        alumnoId: r.id,
        nombre: r.persona?.nombre ?? '',
        enroladoEn: r.persona?.rostroEnroladoEn ?? null,
        accion: 'Quitar el rostro a mano en Hik-Connect (la API no trae cómo) y marcarlo como hecho',
      })),
    };
  }

  /** Reintenta las bajas pendientes. Los rostros no tienen endpoint: solo a mano. */
  async reintentar(tenantId: string, donde?: Prisma.AlumnoWhereInput) {
    const { bajas } = await this.pendientes(tenantId, donde);
    let retirados = 0;
    for (const b of bajas) {
      if ((await this.retirarPorBaja(tenantId, b.alumnoId)) === 'RETIRADO') retirados++;
    }
    return { intentados: bajas.length, retirados, pendientes: bajas.length - retirados };
  }

  /** Administración confirma que ya lo hizo a mano en Hik-Connect. */
  async marcarResuelto(tenantId: string, alumnoId: string, tipo: TipoRetiro) {
    const a = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { activo: true, personaId: true, persona: { select: { consintioBiometricos: true } } },
    });
    if (!a) throw new NotFoundException('Alumno no encontrado en este plantel');
    if (tipo === 'BAJA') {
      if (a.activo) throw new BadRequestException('El alumno no está dado de baja.');
      await this.prisma.persona.update({ where: { id: a.personaId }, data: { activo: false, rostroEnroladoEn: null, rostroCicloId: null } });
    } else if (tipo === 'ROSTRO') {
      if (a.persona?.consintioBiometricos) throw new BadRequestException('El consentimiento facial sigue vigente.');
      await this.prisma.persona.update({ where: { id: a.personaId }, data: { rostroEnroladoEn: null, rostroCicloId: null } });
    } else {
      throw new BadRequestException('tipo debe ser BAJA o ROSTRO');
    }
    return { alumnoId, tipo, resuelto: true };
  }
}
