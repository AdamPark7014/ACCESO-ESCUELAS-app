import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from './notificaciones.service';

@Injectable()
export class AsistenciaService {
  private readonly logger = new Logger(AsistenciaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificacionesService,
  ) {}

  async proyectarDesdeEventos(tenantId: string) {
    const eventos = await this.prisma.eventoAcceso.findMany({
      where: { asistencia: null, persona: { tenantId, tipo: 'ALUMNO' } },
      include: {
        persona: {
          include: {
            alumno: { include: { tutores: { include: { tutor: true } } } },
          },
        },
      },
      orderBy: { ocurrioEn: 'asc' },
      take: 500,
    });

    let creados = 0;
    for (const e of eventos) {
      const alumno = e.persona?.alumno;
      if (!alumno) continue;
      const marcaje = await this.prisma.asistenciaMarcaje.create({
        data: {
          tenantId,
          alumnoId: alumno.id,
          eventoAccesoId: e.id,
          ocurrioEn: e.ocurrioEn,
          exitoso: e.exitoso,
          sentido: 'DESCONOCIDO',
        },
      });
      creados++;
      // Fail-open: un aviso roto no deshace el marcaje ya persistido.
      try {
        await this.notificaciones.avisarAcceso({
          tenantId,
          nombreAlumno: e.persona?.nombre ?? 'alumno',
          ocurrioEn: marcaje.ocurrioEn,
          sentido: marcaje.sentido,
          relaciones: alumno.tutores,
        });
      } catch (err) {
        this.logger.warn(`Aviso de asistencia omitido: ${String(err)}`);
      }
    }
    return { creados };
  }

  async delDia(tenantId: string, fechaIso: string) {
    const dia = new Date(fechaIso);
    const inicio = new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate()));
    const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
    return this.prisma.asistenciaMarcaje.findMany({
      where: { tenantId, ocurrioEn: { gte: inicio, lt: fin } },
      include: { alumno: { include: { persona: true, grupo: true } } },
      orderBy: { ocurrioEn: 'asc' },
    });
  }
}
