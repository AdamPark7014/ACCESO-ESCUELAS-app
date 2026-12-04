import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BitacoraService } from '../auditoria/bitacora.service';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenArchivosService } from './archivos/almacen';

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

/** Cinco años (decisión de Adam, 04-12-2026). `EVENTOS_RETENCION_DIAS=0` apaga la purga. */
export const RETENCION_DIAS_POR_OMISION = 1825;

/** Filas por plantel y por corrida: lo que sobre se exporta y purga la noche siguiente. */
const LOTE = 20_000;

type Celda = string | number | boolean | null | undefined | Date;

/** CSV con comillas cuando hacen falta (RFC 4180) y fechas ISO. */
export function aCsv(encabezados: string[], filas: Celda[][]): string {
  const celda = (v: Celda) => {
    if (v === null || v === undefined) return '';
    const s = v instanceof Date ? v.toISOString() : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [encabezados, ...filas].map((f) => f.map(celda).join(',')).join('\r\n') + '\r\n';
}

/** El ciclo escolar al que pertenece una fecha, o «sin-ciclo». */
export function cicloDe(fecha: Date, ciclos: ReadonlyArray<{ nombre: string; inicia: Date; termina: Date }>): string {
  const c = ciclos.find((x) => fecha >= x.inicia && fecha <= x.termina);
  return c ? c.nombre : 'sin-ciclo';
}

const segmento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60) || 'x';

/**
 * Purga diaria de EventoAcceso y AsistenciaMarcaje, **exportando antes**.
 *
 * Auditoría 04-12-2026: la purga borraba al año sin dejar copia. Ahora:
 *
 * 1. Retención de 5 años por omisión (`EVENTOS_RETENCION_DIAS`, 0 la apaga).
 * 2. Por cada plantel, lo vencido se exporta a CSV —un archivo por ciclo
 *    escolar y por tabla— al almacén **cifrado** (AES-256-GCM, el mismo de las
 *    entregas), en `retencion/<plantel>/<ciclo>/…`.
 * 3. Solo se borran las filas que entraron en un archivo guardado. Si una
 *    subida falla, ese plantel no se purga esa noche.
 * 4. Un evento sin plantel (sin persona ni puerta conocidas) no se puede
 *    atribuir a nadie, así que no se exporta ni se borra.
 *
 * A las 4 AM para no solaparse con la bitácora (3 AM). AsistenciaMarcaje
 * apunta a EventoAcceso con onDelete: SetNull: se borran primero los marcajes.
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
    private readonly almacen: AlmacenArchivosService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgar(): Promise<{
    eventosBorrados: number;
    asistenciasBorradas: number;
    archivos: number;
    plantelesOmitidos: number;
    corteEn: string;
  } | null> {
    const dias = Number(this.config.get('EVENTOS_RETENCION_DIAS', RETENCION_DIAS_POR_OMISION));
    if (!Number.isFinite(dias) || dias <= 0) return null;

    const corte = new Date(this.reloj.ahora().getTime() - dias * 24 * 60 * 60 * 1000);
    const tenants = await this.prisma.tenant.findMany({ select: { id: true } });

    let eventosBorrados = 0;
    let asistenciasBorradas = 0;
    let archivos = 0;
    let plantelesOmitidos = 0;

    for (const { id: tenantId } of tenants) {
      try {
        const r = await this.purgarPlantel(tenantId, corte);
        eventosBorrados += r.eventos;
        asistenciasBorradas += r.asistencias;
        archivos += r.archivos;
      } catch (e) {
        plantelesOmitidos++;
        this.logger.error(`Retención: el plantel ${tenantId} no se purgó (${(e as Error).message}).`);
      }
    }

    if (eventosBorrados > 0 || asistenciasBorradas > 0 || plantelesOmitidos > 0) {
      this.logger.log(
        `Purga eventos: ${eventosBorrados} eventos, ${asistenciasBorradas} asistencias, ${archivos} archivos, ${plantelesOmitidos} planteles omitidos, corte ${corte.toISOString()}`,
      );
      await this.bitacora.registrar({
        accion: 'eventos.purga',
        metodo: 'CRON',
        ruta: '(programado)',
        exito: plantelesOmitidos === 0,
        codigo: plantelesOmitidos === 0 ? 200 : 207,
        duracionMs: 0,
        detalle: { eventosBorrados, asistenciasBorradas, archivos, plantelesOmitidos, retencionDias: dias, corteEn: corte.toISOString() },
      });
    }

    return { eventosBorrados, asistenciasBorradas, archivos, plantelesOmitidos, corteEn: corte.toISOString() };
  }

  /** Exporta y luego borra lo vencido de un plantel. Lanza si una subida falla (y entonces no borra nada). */
  private async purgarPlantel(tenantId: string, corte: Date) {
    const vencido = { lt: corte };
    const [marcajes, eventos] = await Promise.all([
      this.prisma.asistenciaMarcaje.findMany({
        where: { tenantId, OR: [{ ocurrioEn: vencido }, { evento: { ocurrioEn: vencido } }] },
        select: { id: true, alumnoId: true, eventoAccesoId: true, ocurrioEn: true, sentido: true, exitoso: true, clasificacion: true },
        orderBy: { ocurrioEn: 'asc' },
        take: LOTE,
      }),
      this.prisma.eventoAcceso.findMany({
        where: {
          ocurrioEn: vencido,
          OR: [{ persona: { tenantId } }, { puerta: { sitio: { tenantId } } }],
        },
        select: { id: true, hctEventId: true, ocurrioEn: true, tipo: true, exitoso: true, personaId: true, personaNombre: true, puertaId: true, puertaNombre: true },
        orderBy: { ocurrioEn: 'asc' },
        take: LOTE,
      }),
    ]);
    if (marcajes.length === 0 && eventos.length === 0) return { eventos: 0, asistencias: 0, archivos: 0 };

    const ciclos = await this.prisma.cicloEscolar.findMany({
      where: { tenantId },
      select: { nombre: true, inicia: true, termina: true },
    });
    const sello = this.reloj.ahora().toISOString().replace(/[:.]/g, '-');
    const porCiclo = <T extends { ocurrioEn: Date }>(filas: T[]) => {
      const m = new Map<string, T[]>();
      for (const f of filas) {
        const c = cicloDe(f.ocurrioEn, ciclos);
        m.set(c, [...(m.get(c) ?? []), f]);
      }
      return m;
    };

    // 1) Exportar. Cualquier falla lanza y el plantel no se toca.
    let archivos = 0;
    for (const [ciclo, filas] of porCiclo(marcajes)) {
      const csv = aCsv(
        ['id', 'alumnoId', 'eventoAccesoId', 'ocurrioEn', 'sentido', 'exitoso', 'clasificacion', 'ciclo'],
        filas.map((f) => [f.id, f.alumnoId, f.eventoAccesoId, f.ocurrioEn, f.sentido, f.exitoso, f.clasificacion, ciclo]),
      );
      await this.almacen.guardarCifrado(`retencion/${segmento(tenantId)}/${segmento(ciclo)}/asistencia-${sello}.csv`, Buffer.from(csv, 'utf8'));
      archivos++;
    }
    for (const [ciclo, filas] of porCiclo(eventos)) {
      const csv = aCsv(
        ['id', 'hctEventId', 'ocurrioEn', 'tipo', 'exitoso', 'personaId', 'personaNombre', 'puertaId', 'puertaNombre', 'ciclo'],
        filas.map((f) => [f.id, f.hctEventId, f.ocurrioEn, f.tipo, f.exitoso, f.personaId, f.personaNombre, f.puertaId, f.puertaNombre, ciclo]),
      );
      await this.almacen.guardarCifrado(`retencion/${segmento(tenantId)}/${segmento(ciclo)}/eventos-${sello}.csv`, Buffer.from(csv, 'utf8'));
      archivos++;
    }

    // 2) Borrar exactamente lo exportado: marcajes primero.
    const { count: asistencias } = marcajes.length
      ? await this.prisma.asistenciaMarcaje.deleteMany({ where: { id: { in: marcajes.map((m) => m.id) } } })
      : { count: 0 };
    const { count: eventosN } = eventos.length
      ? await this.prisma.eventoAcceso.deleteMany({ where: { id: { in: eventos.map((e) => e.id) } } })
      : { count: 0 };
    return { eventos: eventosN, asistencias, archivos };
  }
}
