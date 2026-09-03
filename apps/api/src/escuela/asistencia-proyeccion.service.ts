import { Injectable, Logger } from '@nestjs/common';
import type { SentidoPaso } from '@prisma/client';
import {
  sentidoDesdePuerta,
  type AsistenciaSink,
  type EventoParaProyectar,
} from '../hikvision/asistencia-sink';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from './notificaciones.service';

/**
 * Proyecta un EventoAcceso recién creado a AsistenciaMarcaje + aviso a tutores.
 * Idempotente por eventoAccesoId (único). Fail-open en notificaciones.
 */
@Injectable()
export class AsistenciaProyeccionService implements AsistenciaSink {
  private readonly logger = new Logger(AsistenciaProyeccionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificacionesService,
  ) {}

  async proyectarEventoCreado(evento: EventoParaProyectar): Promise<boolean> {
    if (!evento.personaId) return false;

    const persona = await this.prisma.persona.findUnique({
      where: { id: evento.personaId },
      include: {
        alumno: { include: { tutores: { include: { tutor: true } } } },
      },
    });
    if (!persona || persona.tipo !== 'ALUMNO' || !persona.alumno) return false;

    const ya = await this.prisma.asistenciaMarcaje.findUnique({
      where: { eventoAccesoId: evento.id },
    });
    if (ya) return false;

    const sentido = await this.resolverSentido(evento.puertaId);

    const marcaje = await this.prisma.asistenciaMarcaje.create({
      data: {
        tenantId: persona.tenantId,
        alumnoId: persona.alumno.id,
        eventoAccesoId: evento.id,
        ocurrioEn: evento.ocurrioEn,
        exitoso: evento.exitoso,
        sentido,
      },
    });

    try {
      await this.notificaciones.avisarAcceso({
        tenantId: persona.tenantId,
        nombreAlumno: persona.nombre,
        ocurrioEn: marcaje.ocurrioEn,
        sentido: marcaje.sentido,
        relaciones: persona.alumno.tutores,
      });
    } catch (err) {
      this.logger.warn(`Aviso de acceso omitido (marcaje ya quedó): ${String(err)}`);
    }
    return true;
  }

  private async resolverSentido(puertaId: string | null): Promise<SentidoPaso> {
    if (!puertaId) return 'DESCONOCIDO';
    const puerta = await this.prisma.puerta.findUnique({
      where: { id: puertaId },
      select: { sentido: true },
    });
    return sentidoDesdePuerta(puerta);
  }
}
