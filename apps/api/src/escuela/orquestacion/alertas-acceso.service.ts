import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { alcanceParaListar, dondeAlumno } from '../alcance-direccion';
import { inicioDelDiaEnZona, ventanaDeHoy, zonaEscolar } from '../dominio/zona-escolar';
import type { AtenderAlertaDto, ListarAlertasDto } from './orquestacion.dto';

/**
 * Las alertas de puerta: lo que levantaron las reglas del plantel.
 *
 * Una alerta no se borra: se atiende o se descarta, con quién y con una nota.
 * El valor no está solo en el aviso del momento sino en poder contestar,
 * semanas después, «¿qué vio la caseta ese día y qué hizo?».
 */
@Injectable()
export class AlertasAccesoService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Una dirección con nivel o carrera solo ve y atiende las alertas de SUS alumnos (decisión a, 05-12-2026): la
   * alerta trae el nombre del menor. Sin nivel ni carrera: 403 que dice qué hacer.
   */
  private async recorte(tenantId: string, quien?: UsuarioActual): Promise<Prisma.AlertaAccesoWhereInput> {
    if (!quien) return {};
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    return alcance.tipo === 'TODO' ? {} : { persona: { is: { alumno: { is: dondeAlumno(alcance) } } } };
  }

  async listar(tenantId: string, f: ListarAlertasDto, quien?: UsuarioActual) {
    const zona = zonaEscolar();
    const where: Prisma.AlertaAccesoWhereInput = { tenantId, ...(await this.recorte(tenantId, quien)) };
    const estado = f.estado ?? 'ABIERTA';
    if (estado !== 'TODAS') where.estado = estado;
    if (f.severidad) where.severidad = f.severidad;
    if (f.desde || f.hasta) {
      where.ocurrioEn = {
        ...(f.desde ? { gte: inicioDelDiaEnZona(f.desde, zona) } : {}),
        ...(f.hasta ? { lt: inicioDelDiaEnZona(siguiente(f.hasta), zona) } : {}),
      };
    }
    const [alertas, total] = await Promise.all([
      this.prisma.alertaAcceso.findMany({
        where,
        // Lo urgente primero, y dentro de cada severidad lo más reciente.
        orderBy: [{ severidad: 'desc' }, { ocurrioEn: 'desc' }],
        take: f.limite ?? 50,
      }),
      this.prisma.alertaAcceso.count({ where }),
    ]);
    return { alertas, total };
  }

  /** El contador de la caseta y del panel: abiertas, por severidad, y las de hoy. */
  async resumen(tenantId: string, quien?: UsuarioActual) {
    const hoy = ventanaDeHoy({ zona: zonaEscolar() });
    const recorte = await this.recorte(tenantId, quien);
    const [porSeveridad, hoyTotal] = await Promise.all([
      this.prisma.alertaAcceso.groupBy({
        by: ['severidad'],
        where: { tenantId, estado: 'ABIERTA', ...recorte },
        _count: { _all: true },
      }),
      this.prisma.alertaAcceso.count({
        where: { tenantId, ocurrioEn: { gte: hoy.inicio, lt: hoy.fin }, ...recorte },
      }),
    ]);
    const abiertas = { INFO: 0, ATENCION: 0, URGENTE: 0 };
    for (const g of porSeveridad) abiertas[g.severidad] = g._count._all;
    return {
      abiertas,
      totalAbiertas: abiertas.INFO + abiertas.ATENCION + abiertas.URGENTE,
      hoy: hoyTotal,
    };
  }

  async atender(tenantId: string, id: string, dto: AtenderAlertaDto, quien: UsuarioActual) {
    const recorte = await this.recorte(tenantId, quien);
    const alerta = await this.prisma.alertaAcceso.findFirst({ where: { id, tenantId, ...recorte } });
    if (!alerta) throw new NotFoundException('Esa alerta no existe en este plantel.');
    if (alerta.estado !== 'ABIERTA') {
      throw new BadRequestException(
        `Esta alerta ya fue ${alerta.estado === 'ATENDIDA' ? 'atendida' : 'descartada'}${
          alerta.atendidaPorNombre ? ` por ${alerta.atendidaPorNombre}` : ''
        }.`,
      );
    }
    // Compara-y-cambia: si dos personas atienden la misma alerta a la vez,
    // solo una gana y la otra recibe el aviso de arriba en su siguiente intento.
    const r = await this.prisma.alertaAcceso.updateMany({
      where: { id, tenantId, estado: 'ABIERTA' },
      data: {
        estado: dto.estado,
        nota: dto.nota?.trim() || null,
        atendidaEn: new Date(),
        atendidaPorId: quien.id,
        atendidaPorNombre: quien.nombre ?? quien.email,
      },
    });
    if (r.count === 0) throw new BadRequestException('Alguien más acaba de atender esta alerta.');
    return this.prisma.alertaAcceso.findUnique({ where: { id } });
  }

  /** Atiende de golpe todas las abiertas (p. ej. al cerrar la jornada). */
  async atenderTodas(tenantId: string, dto: AtenderAlertaDto, quien: UsuarioActual) {
    const r = await this.prisma.alertaAcceso.updateMany({
      where: { tenantId, estado: 'ABIERTA', ...(await this.recorte(tenantId, quien)) },
      data: {
        estado: dto.estado,
        nota: dto.nota?.trim() || null,
        atendidaEn: new Date(),
        atendidaPorId: quien.id,
        atendidaPorNombre: quien.nombre ?? quien.email,
      },
    });
    return { actualizadas: r.count };
  }
}

function siguiente(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
