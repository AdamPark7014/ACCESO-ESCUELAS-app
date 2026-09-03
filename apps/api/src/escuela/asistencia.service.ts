import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';

@Injectable()
export class AsistenciaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly proyeccion: AsistenciaProyeccionService,
  ) {}

  async proyectarDesdeEventos(tenantId: string) {
    const eventos = await this.prisma.eventoAcceso.findMany({
      where: { asistencia: null, persona: { tenantId, tipo: 'ALUMNO' } },
      select: {
        id: true,
        personaId: true,
        puertaId: true,
        ocurrioEn: true,
        exitoso: true,
      },
      orderBy: { ocurrioEn: 'asc' },
      take: 500,
    });

    let creados = 0;
    for (const e of eventos) {
      if (await this.proyeccion.proyectarEventoCreado(e)) creados++;
    }
    return { creados };
  }

  async delDia(tenantId: string, fechaIso: string, opts?: { tutorId?: string }) {
    const dia = new Date(fechaIso);
    const inicio = new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate()));
    const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
    return this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        ...(opts?.tutorId
          ? { alumno: { tutores: { some: { tutorId: opts.tutorId } } } }
          : {}),
      },
      include: { alumno: { include: { persona: true, grupo: true } } },
      orderBy: { ocurrioEn: 'asc' },
    });
  }
}
