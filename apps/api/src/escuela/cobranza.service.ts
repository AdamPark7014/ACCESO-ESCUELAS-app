import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolverQuienPaga } from './dominio/cobranza';

@Injectable()
export class CobranzaService {
  constructor(private readonly prisma: PrismaService) {}

  async emitirCargosDelCiclo(tenantId: string, cicloId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const alumnos = await this.prisma.alumno.findMany({ where: { tenantId, activo: true } });
    let emitidos = 0;
    for (const a of alumnos) {
      const quien = resolverQuienPaga(tenant.politicaCobro);
      await this.prisma.cargoPlataforma.upsert({
        where: { alumnoId_cicloId: { alumnoId: a.id, cicloId } },
        update: {},
        create: {
          tenantId,
          alumnoId: a.id,
          cicloId,
          quienPaga: quien,
          montoCentavos: tenant.montoAnualCentavos,
          moneda: tenant.moneda,
        },
      });
      emitidos++;
    }
    return { emitidos, montoCentavos: tenant.montoAnualCentavos, moneda: tenant.moneda };
  }

  async resumen(tenantId: string) {
    const cargos = await this.prisma.cargoPlataforma.findMany({ where: { tenantId } });
    const porEstado = cargos.reduce<Record<string, number>>((acc, c) => {
      acc[c.estado] = (acc[c.estado] ?? 0) + 1;
      return acc;
    }, {});
    const cicloVigente = await this.prisma.cicloEscolar.findFirst({
      where: { tenantId, vigente: true },
      orderBy: { inicia: 'desc' },
    });
    return {
      total: cargos.length,
      porEstado,
      pesosPendientes:
        cargos.filter((c) => c.estado === 'PENDIENTE').reduce((s, c) => s + c.montoCentavos, 0) /
        100,
      cicloVigente,
    };
  }

  // WEB-COBRO
  listarCiclos(tenantId: string) {
    return this.prisma.cicloEscolar.findMany({
      where: { tenantId },
      orderBy: { inicia: 'desc' },
    });
  }
}

