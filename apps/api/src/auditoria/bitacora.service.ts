import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { sanear } from './redact';

export interface EntradaBitacora {
  usuario?: UsuarioActual;
  /**
   * Tenant de QUIEN actúa, no el que pidió. Es una llave foránea: si aquí
   * pusiéramos el tenant objetivo, un intento contra un tenant inexistente
   * reventaría el insert — y ese es justo el evento que hay que conservar.
   */
  tenantId?: string | null;
  accion: string;
  metodo: string;
  ruta: string;
  exito: boolean;
  codigo: number;
  duracionMs: number;
  detalle?: unknown;
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class BitacoraService {
  private readonly logger = new Logger(BitacoraService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Purga programada.
   *
   * Sin esto la tabla crece para siempre: una sola puerta con tráfico normal
   * deja decenas de miles de renglones al año. Se borra por antigüedad y el
   * borrado se registra a sí mismo — una purga silenciosa en una bitácora de
   * seguridad es indistinguible de alguien tapando sus huellas.
   *
   * BITACORA_RETENCION_DIAS = 0 desactiva la purga.
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgar(): Promise<{ borrados: number; corteEn: string } | null> {
    const dias = Number(this.config.get('BITACORA_RETENCION_DIAS', 365));
    if (!Number.isFinite(dias) || dias <= 0) return null;

    const corte = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
    const { count } = await this.prisma.bitacora.deleteMany({
      where: { ocurrioEn: { lt: corte } },
    });

    if (count > 0) {
      this.logger.log(`Purga: ${count} registros anteriores a ${corte.toISOString()}`);
      await this.registrar({
        accion: 'bitacora.purga',
        metodo: 'CRON',
        ruta: '(programado)',
        exito: true,
        codigo: 200,
        duracionMs: 0,
        detalle: { borrados: count, retencionDias: dias, corteEn: corte.toISOString() },
      });
    }
    return { borrados: count, corteEn: corte.toISOString() };
  }

  /** Delegado a `./redact` — la suite lo prueba sin cargar Nest. */
  static sanear(valor: unknown, profundidad = 0): unknown {
    return sanear(valor, profundidad);
  }

  /**
   * Registrar nunca debe tumbar la operación que se está auditando: si la
   * bitácora falla, se queda en el log del servidor y la request sigue.
   */
  async registrar(e: EntradaBitacora): Promise<void> {
    const datos = {
      usuarioId: e.usuario?.id ?? null,
      usuarioEmail: e.usuario?.email ?? null,
      // El rol de la cuenta, no el «como» con el que entró por su ámbito.
      usuarioRol: e.usuario?.rolReal ?? e.usuario?.rol ?? null,
      tenantId: e.tenantId ?? e.usuario?.tenantId ?? null,
      accion: e.accion,
      metodo: e.metodo,
      ruta: e.ruta,
      exito: e.exito,
      codigo: e.codigo,
      duracionMs: e.duracionMs,
      detalle: BitacoraService.sanear(e.detalle) as never,
      ip: e.ip ?? null,
      userAgent: e.userAgent?.slice(0, 300) ?? null,
    };

    try {
      await this.prisma.bitacora.create({ data: datos as never });
    } catch (err) {
      // Segundo intento sin las llaves foráneas. Una bitácora de seguridad que
      // pierde registros en silencio es peor que no tenerla: prefiere una
      // entrada huérfana a un hueco.
      try {
        await this.prisma.bitacora.create({
          data: { ...datos, tenantId: null, usuarioId: null } as never,
        });
        this.logger.warn(`"${e.accion}" se registró sin relaciones: ${(err as Error).message}`);
      } catch (err2) {
        this.logger.error(`No se pudo registrar "${e.accion}": ${(err2 as Error).message}`);
      }
    }
  }

  async consultar(filtros: {
    tenantId?: string | null;
    usuarioId?: string;
    accion?: string;
    desde?: Date;
    hasta?: Date;
    soloFallos?: boolean;
    pagina?: number;
    porPagina?: number;
  }) {
    const porPagina = Math.min(filtros.porPagina ?? 100, 500);
    const pagina = Math.max(filtros.pagina ?? 1, 1);

    const where = {
      ...(filtros.tenantId !== undefined ? { tenantId: filtros.tenantId } : {}),
      ...(filtros.usuarioId ? { usuarioId: filtros.usuarioId } : {}),
      ...(filtros.accion ? { accion: { startsWith: filtros.accion } } : {}),
      ...(filtros.soloFallos ? { exito: false } : {}),
      ...(filtros.desde || filtros.hasta
        ? {
            ocurrioEn: {
              ...(filtros.desde ? { gte: filtros.desde } : {}),
              ...(filtros.hasta ? { lte: filtros.hasta } : {}),
            },
          }
        : {}),
    };

    const [total, lista] = await Promise.all([
      this.prisma.bitacora.count({ where }),
      this.prisma.bitacora.findMany({
        where,
        orderBy: { ocurrioEn: 'desc' },
        skip: (pagina - 1) * porPagina,
        take: porPagina,
      }),
    ]);

    return { total, pagina, porPagina, lista };
  }
}
