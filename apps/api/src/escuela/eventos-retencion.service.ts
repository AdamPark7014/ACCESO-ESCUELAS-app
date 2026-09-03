import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Reloj inyectable: en producción es `Date.now`; en tests se fija para no
 * depender del reloj real al calcular el corte de retención.
 */
export type RelojRetencion = {
  ahora: () => Date;
};

const relojPorDefecto: RelojRetencion = {
  ahora: () => new Date(),
};

/**
 * Purga diaria de EventoAcceso y AsistenciaMarcaje.
 *
 * Alineada a la bitácora (`BITACORA_RETENCION_DIAS`), pero a las 4 AM para no
 * solaparse con el cron de las 3 AM. EVENTOS_RETENCION_DIAS = 0 desactiva.
 *
 * AsistenciaMarcaje apunta a EventoAcceso con onDelete: SetNull; hay que
 * borrar los marcajes primero (por antigüedad o por evento antiguo) para no
 * dejar huérfanos con FK nula.
 */
@Injectable()
export class EventosRetencionService {
  private readonly logger = new Logger(EventosRetencionService.name);

  /** Overridable en tests (reloj inyectado). */
  reloj: RelojRetencion = relojPorDefecto;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly bitacora: BitacoraService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgar(): Promise<{
    eventosBorrados: number;
    asistenciasBorradas: number;
    corteEn: string;
  } | null> {
    const dias = Number(this.config.get('EVENTOS_RETENCION_DIAS', 365));
    if (!Number.isFinite(dias) || dias <= 0) return null;

    const corte = new Date(
      this.reloj.ahora().getTime() - dias * 24 * 60 * 60 * 1000,
    );

    // Primero marcajes: por fecha propia o ligados a un evento ya vencido.
    const { count: asistenciasBorradas } =
      await this.prisma.asistenciaMarcaje.deleteMany({
        where: {
          OR: [
            { ocurrioEn: { lt: corte } },
            { evento: { ocurrioEn: { lt: corte } } },
          ],
        },
      });

    const { count: eventosBorrados } = await this.prisma.eventoAcceso.deleteMany({
      where: { ocurrioEn: { lt: corte } },
    });

    if (eventosBorrados > 0 || asistenciasBorradas > 0) {
      this.logger.log(
        `Purga eventos: ${eventosBorrados} eventos, ${asistenciasBorradas} asistencias anteriores a ${corte.toISOString()}`,
      );
      await this.bitacora.registrar({
        accion: 'eventos.purga',
        metodo: 'CRON',
        ruta: '(programado)',
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle: {
          eventosBorrados,
          asistenciasBorradas,
          retencionDias: dias,
          corteEn: corte.toISOString(),
        },
      });
    }

    return {
      eventosBorrados,
      asistenciasBorradas,
      corteEn: corte.toISOString(),
    };
  }
}
