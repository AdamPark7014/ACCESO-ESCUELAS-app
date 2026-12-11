import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { alcanceParaListar, dondeAlumno } from './alcance-direccion';
import { resolverQuienPaga } from './dominio/cobranza';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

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

  /**
   * El resumen de cobranza. Una dirección con nivel o carrera lo recibe calculado solo sobre los cargos de
   * los alumnos de su recorte (decisión a, 05-12-2026): ni el total ni los pendientes cuentan a otros niveles.
   */
  async resumen(tenantId: string, quien: UsuarioActual) {
    const direccion = await alcanceParaListar(this.prisma, tenantId, quien);
    const cargos = await this.prisma.cargoPlataforma.findMany({
      where: { tenantId, ...(direccion.tipo === 'TODO' ? {} : { alumno: dondeAlumno(direccion) }) },
    });
    const porEstado = cargos.reduce<Record<string, number>>((acc, c) => {
      acc[c.estado] = (acc[c.estado] ?? 0) + 1;
      return acc;
    }, {});
    const cicloVigente = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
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

