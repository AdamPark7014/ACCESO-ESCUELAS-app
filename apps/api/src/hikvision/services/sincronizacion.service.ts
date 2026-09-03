import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { HctService } from './hct.service';

/**
 * Espeja áreas y puertas de HCT a la base local.
 *
 * Por qué existe: con 5 req/s no puedes preguntarle a Hikvision cada vez que
 * alguien abre una pantalla. El inventario cambia poco; se sincroniza cada
 * hora y todo lo demás lee de Postgres.
 */
@Injectable()
export class SincronizacionService {
  private readonly logger = new Logger(SincronizacionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sincronizarPeriodicamente() {
    if (!this.hct.configurado) return;
    const tenants = await this.prisma.tenant.findMany({ where: { activo: true } });
    for (const t of tenants) {
      try {
        await this.sincronizarTenant(t.id);
      } catch (e) {
        this.logger.error(`Tenant ${t.slug}: ${(e as Error).message}`);
      }
    }
  }

  /** Trae el inventario completo y lo deja idéntico en la BD. */
  async sincronizarTenant(tenantId: string) {
    const inicio = Date.now();
    let sitios = 0;
    let puertas = 0;

    for (let pagina = 1; ; pagina++) {
      const res = await this.hct.api.areas(pagina, 100);
      const lista = res.list ?? [];
      if (lista.length === 0) break;

      for (const area of lista) {
        const sitio = await this.prisma.sitio.upsert({
          where: { tenantId_hctAreaId: { tenantId, hctAreaId: area.areaId } },
          update: { nombre: area.areaName, sincronizado: new Date() },
          create: { tenantId, hctAreaId: area.areaId, nombre: area.areaName },
        });
        sitios++;
        puertas += await this.sincronizarPuertas(sitio.id, area.areaId);
      }

      const total = res.total ?? res.totalCount ?? 0;
      if (pagina * 100 >= total) break;
    }

    const ms = Date.now() - inicio;
    this.logger.log(`Tenant ${tenantId}: ${sitios} sitios, ${puertas} puertas (${ms} ms)`);
    return { sitios, puertas, ms };
  }

  private async sincronizarPuertas(sitioId: string, hctAreaId: string): Promise<number> {
    const res = await this.hct.api.puertasDeArea(hctAreaId, 1, 100);
    const lista = res.list ?? [];

    for (const p of lista) {
      // `sentido` es config local de la escuela: create arranca en DESCONOCIDO;
      // update no lo toca para no borrar ENTRADA/SALIDA tras una sync.
      await this.prisma.puerta.upsert({
        where: { sitioId_hctResourceId: { sitioId, hctResourceId: p.resourceId } },
        update: {
          nombre: p.doorName,
          deviceSerial: p.deviceSerial ?? null,
          sincronizado: new Date(),
        },
        create: {
          sitioId,
          hctResourceId: p.resourceId,
          nombre: p.doorName,
          deviceSerial: p.deviceSerial ?? null,
          sentido: 'DESCONOCIDO',
        },
      });
    }
    return lista.length;
  }
}
