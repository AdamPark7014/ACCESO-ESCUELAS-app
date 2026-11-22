import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { NivelEscolar, ReglaAcceso as ReglaFila, TipoPersona } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { ClasificacionPaso, SentidoAcceso } from '../dominio/acceso';
import {
  orquestarPaso,
  type DictamenOrquestacion,
  type PasoParaOrquestar,
  type ReglaAcceso,
} from '../dominio/orquestacion';
import { fechaEnZona, zonaEscolar } from '../dominio/zona-escolar';
import { horaLocalHhMm, minutosDeHhMm } from '../jornada.dominio';

/** Cuánto vive en memoria la lista de reglas activas de un plantel. */
const VIDA_CACHE_MS = 60_000;

/** Lo que la proyección sabe de un paso cuando pide el dictamen. */
export interface PasoObservadoParaReglas {
  tenantId: string;
  personaId: string;
  tipoPersona: TipoPersona;
  nivel: NivelEscolar | null;
  grupoId: string | null;
  puertaId: string | null;
  sentido: SentidoAcceso;
  ocurrioEn: Date;
  clasificacionBase: ClasificacionPaso | null;
  /** «HH:MM» límite de entrada de su nivel, para medir cuánto llegó tarde. */
  entradaHasta: string | null;
}

/** Fila de Prisma → regla del dominio. */
export function reglaDesdeFila(f: ReglaFila): ReglaAcceso {
  return {
    id: f.id,
    nombre: f.nombre,
    activa: f.activa,
    prioridad: f.prioridad,
    efecto: f.efecto,
    tiposPersona: f.tiposPersona,
    niveles: f.niveles,
    grupoIds: f.grupoIds,
    personaIds: f.personaIds,
    puertaIds: f.puertaIds,
    sentido: f.sentido,
    diasSemana: f.diasSemana,
    horaDesde: f.horaDesde,
    horaHasta: f.horaHasta,
    vigenteDesde: f.vigenteDesde,
    vigenteHasta: f.vigenteHasta,
    calendario: f.calendario,
    toleranciaMin: f.toleranciaMin,
    severidad: f.severidad,
    mensaje: f.mensaje,
  };
}

/** 1 = lunes … 7 = domingo, para una fecha local «AAAA-MM-DD». */
export function diaSemanaIso(fecha: string): number {
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * Puente entre la base y el evaluador puro de reglas.
 *
 * Es el único lugar que arma un `PasoParaOrquestar` a partir de un paso real,
 * y lo usan las tres rutas que tienen que coincidir: la proyección en vivo, la
 * reclasificación del pasado y el simulador del panel. Si un día divergieran,
 * el director vería en el simulador un resultado y en el expediente otro.
 *
 * **Falla abierta.** Si la base de reglas no responde, el dictamen es el del
 * motor sin reglas: la asistencia se registra igual, el tutor recibe su aviso
 * de siempre y solo se pierden las alertas. Lo contrario —que una tabla de
 * configuración caída borre la asistencia de un niño que sí llegó— es
 * exactamente el error que este proyecto existe para no cometer.
 */
@Injectable()
export class OrquestacionService {
  private readonly logger = new Logger(OrquestacionService.name);
  private readonly cache = new Map<string, { hasta: number; reglas: ReglaAcceso[] }>();

  constructor(private readonly prisma: PrismaService) {}

  /** Olvida las reglas en memoria de un plantel. Lo llama cada escritura. */
  invalidar(tenantId: string): void {
    this.cache.delete(tenantId);
  }

  async reglasActivas(tenantId: string, ahora = Date.now()): Promise<ReglaAcceso[]> {
    const hit = this.cache.get(tenantId);
    if (hit && hit.hasta > ahora) return hit.reglas;
    const filas = await this.prisma.reglaAcceso.findMany({ where: { tenantId, activa: true } });
    const reglas = filas.map(reglaDesdeFila);
    this.cache.set(tenantId, { hasta: ahora + VIDA_CACHE_MS, reglas });
    return reglas;
  }

  /**
   * ¿Es día sin clases para este nivel? Cuenta el día del plantel entero
   * (`nivel` nulo) y el del nivel del alumno. Para el personal, que no tiene
   * nivel, solo cuenta el del plantel entero.
   */
  async esDiaNoLaborable(
    tenantId: string,
    fecha: string,
    nivel: NivelEscolar | null,
  ): Promise<boolean> {
    const n = await this.prisma.diaNoLaborable.count({
      where: {
        tenantId,
        fecha: new Date(`${fecha}T00:00:00Z`),
        OR: nivel ? [{ nivel: null }, { nivel }] : [{ nivel: null }],
      },
    });
    return n > 0;
  }

  /** Arma el paso en el vocabulario de las reglas, en la hora del plantel. */
  async construirPaso(
    p: PasoObservadoParaReglas,
    zona = zonaEscolar(),
  ): Promise<PasoParaOrquestar> {
    const fecha = fechaEnZona(p.ocurrioEn, zona);
    return armarPaso(p, zona, await this.esDiaNoLaborable(p.tenantId, fecha, p.nivel));
  }

  /**
   * Solo la parte de puntualidad del dictamen, para reclasificar el pasado en
   * lote sin una consulta por paso: las reglas y los días sin clases llegan
   * ya cargados. Devuelve la clasificación final (igual o más benévola).
   */
  ajustarPuntualidad(
    p: PasoObservadoParaReglas,
    reglas: readonly ReglaAcceso[],
    diaNoLaborable: boolean,
    zona = zonaEscolar(),
  ): ClasificacionPaso | null {
    if (p.clasificacionBase !== 'RETARDO' || reglas.length === 0) return p.clasificacionBase;
    return orquestarPaso(armarPaso(p, zona, diaNoLaborable), reglas).clasificacion;
  }

  /** El dictamen de un paso real. Nunca lanza: ante cualquier falla, el del motor solo. */
  async dictaminar(p: PasoObservadoParaReglas): Promise<DictamenOrquestacion> {
    try {
      const reglas = await this.reglasActivas(p.tenantId);
      if (reglas.length === 0) return sinReglas(p);
      return orquestarPaso(await this.construirPaso(p), reglas);
    } catch (err) {
      this.logger.warn(`Reglas de acceso omitidas para un paso (falla abierta): ${String(err)}`);
      return sinReglas(p);
    }
  }

  /**
   * Guarda las alertas de un dictamen. Idempotente por (evento, regla): si el
   * sondeo reentrega el evento, la alerta no se duplica. Nunca lanza.
   */
  async registrarAlertas(
    tenantId: string,
    dictamen: DictamenOrquestacion,
    contexto: {
      eventoAccesoId: string | null;
      personaId: string | null;
      personaNombre: string | null;
      puertaNombre: string | null;
      ocurrioEn: Date;
    },
  ): Promise<number> {
    let creadas = 0;
    for (const a of dictamen.alertas) {
      try {
        await this.prisma.alertaAcceso.create({
          data: {
            tenantId,
            eventoAccesoId: contexto.eventoAccesoId,
            personaId: contexto.personaId,
            reglaId: a.reglaId,
            personaNombre: contexto.personaNombre,
            puertaNombre: contexto.puertaNombre,
            reglaNombre: a.reglaNombre,
            codigo: a.codigo,
            severidad: a.severidad,
            mensaje: a.mensaje,
            ocurrioEn: contexto.ocurrioEn,
          },
        });
        creadas++;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
        this.logger.warn(`Alerta de acceso no guardada: ${String(err)}`);
      }
    }
    return creadas;
  }
}

/** Paso del dominio a partir de uno observado. Puro: el día sin clases llega resuelto. */
export function armarPaso(
  p: PasoObservadoParaReglas,
  zona: string,
  diaNoLaborable: boolean,
): PasoParaOrquestar {
  const fecha = fechaEnZona(p.ocurrioEn, zona);
  const hora = horaLocalHhMm(p.ocurrioEn, zona);
  let minutosTarde: number | null = null;
  if (p.clasificacionBase === 'RETARDO' && p.entradaHasta) {
    const h = minutosDeHhMm(hora);
    const l = minutosDeHhMm(p.entradaHasta);
    if (h !== null && l !== null) minutosTarde = Math.max(0, h - l);
  }
  return {
    personaId: p.personaId,
    tipoPersona: p.tipoPersona,
    nivel: p.nivel,
    grupoId: p.grupoId,
    puertaId: p.puertaId,
    sentido: p.sentido,
    fecha,
    hora,
    diaSemana: diaSemanaIso(fecha),
    // Sábado y domingo no tienen clases aunque nadie los dé de alta como
    // `DiaNoLaborable`: el calendario solo registra las excepciones entre semana.
    diaNoLaborable: diaNoLaborable || diaSemanaIso(fecha) >= 6,
    clasificacionBase: p.clasificacionBase,
    minutosTarde,
  };
}

/** El dictamen cuando no hay reglas: el motor manda solo. */
export function sinReglas(p: { tipoPersona: TipoPersona; clasificacionBase: ClasificacionPaso | null }): DictamenOrquestacion {
  return {
    clasificacion: p.clasificacionBase,
    clasificacionAjustada: false,
    avisarTutor: p.tipoPersona === 'ALUMNO',
    alertas: [],
    reglasAplicadas: [],
    traza: [],
  };
}
