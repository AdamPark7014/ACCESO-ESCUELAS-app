import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AsistenciaProyeccionService } from './asistencia-proyeccion.service';
import { ventanaDelDia, zonaEscolar } from './dominio/zona-escolar';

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

  /**
   * Marcajes de un día del calendario ESCOLAR. La ventana se calcula en la
   * zona del colegio: en UTC, la salida de las 15:00 y la entrada del día
   * siguiente podían caer en el mismo cajón.
   */
  async delDia(
    tenantId: string,
    fechaIso: string,
    opts?: {
      tutorId?: string;
      grupoIds?: string[];
      grupoId?: string;
      /** Recorte de una dirección con nivel o carrera (decisión de Adam, 05-12-2026). */
      donde?: Prisma.AlumnoWhereInput;
    },
  ) {
    const { inicio, fin } = ventanaDelDia(fechaIso, zonaEscolar());
    const porQuien: Prisma.AlumnoWhereInput | undefined = opts?.tutorId
      ? { tutores: { some: { tutorId: opts.tutorId } } }
      : opts?.grupoId
        ? { grupoId: opts.grupoId }
        : opts?.grupoIds
          ? { grupoId: { in: opts.grupoIds } }
          : undefined;
    const alumnoWhere: Prisma.AlumnoWhereInput | undefined = opts?.donde
      ? porQuien
        ? { AND: [porQuien, opts.donde] }
        : opts.donde
      : porQuien;
    return this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        ...(alumnoWhere ? { alumno: alumnoWhere } : {}),
      },
      include: { alumno: { select: {
        id: true,
        activo: true,
        nivel: true,
        grupoId: true,
        persona: { select: { id: true, nombre: true } },
        grupo: { select: { id: true, nombre: true, nivel: true } },
      } } },
      orderBy: { ocurrioEn: 'asc' },
    });
  }
}
