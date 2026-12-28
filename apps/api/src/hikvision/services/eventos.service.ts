import { Inject, Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ASISTENCIA_SINK,
  type AsistenciaSink,
} from '../asistencia-sink';
import { HctService } from './hct.service';

/**
 * Reloj / programador del sondeo. En producción son `Date` + `setTimeout`;
 * en tests se inyectan stubs para no dormir 500 ms ni depender del reloj real.
 */
export type RelojEventos = {
  ahora: () => Date;
  programar: (fn: () => void, ms: number) => { cancelar: () => void };
};

const relojPorDefecto: RelojEventos = {
  ahora: () => new Date(),
  programar: (fn, ms) => {
    const id = setTimeout(fn, ms);
    return { cancelar: () => clearTimeout(id) };
  },
};

/**
 * Ingesta de eventos de acceso.
 *
 * HCT ofrece dos modos y son EXCLUYENTES: al configurar webhook, las APIs de
 * sondeo pueden dejar de entregar mensajes, y volver atrás requiere soporte
 * técnico de Hikvision. Por eso el modo se elige con HCT_MODO_EVENTOS y este
 * servicio solo sondea cuando vale la pena. Ver docs/ADR-0001.
 *
 * En `polling`: suscribirse, pedir mensajes, CONFIRMARLOS. Si no confirmas,
 * te los reentregan; si no consumes nada en 2 días, la suscripción se cancela
 * sola y se pierden los eventos.
 *
 * Tres garantías para no perder el paso de un niño:
 * 1. Si la suscripción falla al arrancar (sin internet, Hikvision caído), se
 *    reintenta sola con espera creciente. Nadie tiene que reiniciar la API.
 * 2. Un mensaje solo se confirma cuando ya está en la base. Si la base no
 *    responde se deja sin confirmar y Hikvision lo vuelve a entregar.
 * 3. Un mensaje que falla siempre se suelta a los `INTENTOS_POR_MENSAJE`
 *    intentos, para que uno malo no detenga a los demás.
 */
@Injectable()
export class EventosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventosService.name);
  private handle: { cancelar: () => void } | null = null;
  private corriendo = false;

  /** 500 ms es lo que recomienda la documentación oficial. */
  readonly INTERVALO_MS = 500;

  /** Tope de la espera entre intentos cuando algo falla. */
  readonly ESPERA_MAXIMA_MS = 30_000;
  /** Fallos seguidos del sondeo tras los que se vuelve a pedir la suscripción. */
  readonly FALLOS_PARA_RESUSCRIBIR = 5;
  /** Intentos de guardar un mensaje antes de soltarlo (si la base sí responde). */
  readonly INTENTOS_POR_MENSAJE = 10;

  private suscrito = false;
  private fallosSeguidos = 0;
  private ultimoSondeoOkEn: Date | null = null;
  private readonly intentosPorMensaje = new Map<string, number>();

  /** Overridable en tests (reloj inyectado). */
  reloj: RelojEventos = relojPorDefecto;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
    private readonly config: ConfigService,
    @Optional() @Inject(ASISTENCIA_SINK) private readonly asistenciaSink?: AsistenciaSink | null,
  ) {}

  get modo(): 'push' | 'polling' | 'apagado' {
    if (!this.hct.configurado) return 'apagado';
    return this.config.get<string>('HCT_MODO_EVENTOS', 'polling') === 'push' ? 'push' : 'polling';
  }

  async onModuleInit() {
    if (this.modo !== 'polling') {
      this.logger.log(`Modo de eventos: ${this.modo} — el sondeo queda apagado.`);
      return;
    }
    try {
      await this.suscribir();
    } catch (e) {
      this.fallosSeguidos = 1;
      this.logger.error(`No se pudo suscribir; se reintenta solo: ${(e as Error).message}`);
    }
    this.arrancarSondeo();
  }

  /** Cómo va la lectura de los torniquetes, para el diagnóstico de la plataforma. */
  estado() {
    return {
      modo: this.modo,
      suscrito: this.suscrito,
      ultimoSondeoOkEn: this.ultimoSondeoOkEn?.toISOString() ?? null,
      fallosSeguidos: this.fallosSeguidos,
    };
  }

  private async suscribir() {
    await this.hct.api.suscribirseAMensajes({});
    this.suscrito = true;
    this.logger.log('Suscrito a mensajes crudos. Sondeando cada 500 ms.');
  }

  private esperaMs(): number {
    if (this.fallosSeguidos === 0) return this.INTERVALO_MS;
    return Math.min(this.INTERVALO_MS * 2 ** Math.min(this.fallosSeguidos, 10), this.ESPERA_MAXIMA_MS);
  }

  onModuleDestroy() {
    this.handle?.cancelar();
    this.handle = null;
  }

  private arrancarSondeo() {
    const tick = async () => {
      if (!this.corriendo) {
        this.corriendo = true;
        try {
          if (!this.suscrito) await this.suscribir();
          await this.sondearUnaVez();
          this.fallosSeguidos = 0;
          this.ultimoSondeoOkEn = this.reloj.ahora();
        } catch (e) {
          this.fallosSeguidos += 1;
          // La suscripción pudo caducar (2 días sin consumir): se pide otra vez.
          if (this.fallosSeguidos % this.FALLOS_PARA_RESUSCRIBIR === 0) this.suscrito = false;
          this.logger.warn(`Sondeo falló (${this.fallosSeguidos} seguidos): ${(e as Error).message}`);
        } finally {
          this.corriendo = false;
        }
      }
      this.handle = this.reloj.programar(() => {
        void tick();
      }, this.esperaMs());
    };
    this.handle = this.reloj.programar(() => {
      void tick();
    }, this.esperaMs());
  }

  /** Una pasada de sondeo. Público para tests unitarios. */
  async sondearUnaVez() {
    const res = await this.hct.api.obtenerMensajes({});
    const mensajes = res?.list ?? [];
    if (mensajes.length === 0) return;

    const ids: string[] = [];
    let sinGuardar = 0;
    for (const m of mensajes) {
      try {
        const id = await this.guardarEvento(m);
        if (id) ids.push(id);
      } catch (e) {
        sinGuardar += 1;
        this.logger.warn(`Evento sin guardar, se deja sin confirmar: ${(e as Error).message}`);
      }
    }

    // Se confirma lo guardado, incluidos los que no supimos mapear a una
    // persona: si no, se reentregan para siempre y el sondeo nunca avanza.
    if (ids.length > 0) {
      await this.hct.api.completarMensajes({ msgIds: ids });
    }
    // Cuenta como pasada fallida: la siguiente espera más, sin saturar la base.
    if (sinGuardar > 0) {
      throw new Error(`${sinGuardar} evento(s) siguen pendientes de guardar`);
    }
  }

  /**
   * Devuelve el ID de mensaje de HCT para poder confirmarlo. Lanza si no se
   * pudo guardar y conviene que Hikvision lo reentregue.
   */
  async guardarEvento(mensaje: unknown): Promise<string | null> {
    const m = mensaje as Record<string, unknown> | null;
    const msgId =
      (typeof m?.msgId === 'string' && m.msgId) ||
      (typeof m?.id === 'string' && m.id) ||
      undefined;
    if (!msgId) return null;

    const datos = (m?.data as Record<string, unknown> | undefined) ?? m ?? {};
    const horaDelEvento =
      typeof datos?.eventTime === 'string' || typeof datos?.eventTime === 'number'
        ? new Date(datos.eventTime)
        : null;
    // Una hora ilegible no puede costar el paso: se usa la de llegada.
    const ocurrioEn =
      horaDelEvento && !Number.isNaN(horaDelEvento.getTime()) ? horaDelEvento : this.reloj.ahora();

    try {
      // Find-then-create: el upsert con update:{} no distingue create vs noop,
      // y solo queremos proyectar asistencia en el alta real.
      const existente = await this.prisma.eventoAcceso.findUnique({
        where: { hctEventId: msgId },
        select: { id: true },
      });
      if (existente) return msgId;

      const persona = await this.resolverPersona(
        typeof datos?.personId === 'string' ? datos.personId : undefined,
      );
      const puertaId = await this.resolverPuerta(
        typeof datos?.doorId === 'string'
          ? datos.doorId
          : typeof datos?.resourceId === 'string'
            ? datos.resourceId
            : undefined,
        persona?.tenantId,
      );

      const creado = await this.prisma.eventoAcceso.create({
        data: {
          hctEventId: msgId,
          ocurrioEn,
          tipo: typeof datos?.eventType === 'number' ? datos.eventType : null,
          exitoso: datos?.swipeAuthResult !== 2,
          personaNombre: (datos?.personName as string | undefined) ?? null,
          puertaNombre: (datos?.doorName as string | undefined) ?? null,
          personaId: persona?.id ?? null,
          puertaId,
          crudo: mensaje as Prisma.InputJsonValue,
        },
      });

      if (this.asistenciaSink) {
        try {
          await this.asistenciaSink.proyectarEventoCreado({
            id: creado.id,
            personaId: creado.personaId,
            puertaId: creado.puertaId,
            ocurrioEn: creado.ocurrioEn,
            exitoso: creado.exitoso,
          });
        } catch (e) {
          this.logger.warn(
            `Proyección de asistencia omitida para ${msgId}: ${(e as Error).message}`,
          );
        }
      }
    } catch (e) {
      // Carrera de reentrega: otra pasada ya lo guardó.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return msgId;
      if (!this.rendirse(msgId, e)) throw e;
      this.logger.error(
        `Evento ${msgId} se suelta tras ${this.INTENTOS_POR_MENSAJE} intentos sin poder guardarlo: ${(e as Error).message}`,
      );
    }
    this.intentosPorMensaje.delete(msgId);
    return msgId;
  }

  /** ¿Ya no tiene caso insistir con este mensaje? Con la base caída siempre se insiste. */
  private rendirse(msgId: string, e: unknown): boolean {
    if (baseNoDisponible(e)) return false;
    const intentos = (this.intentosPorMensaje.get(msgId) ?? 0) + 1;
    this.intentosPorMensaje.set(msgId, intentos);
    return intentos >= this.INTENTOS_POR_MENSAJE;
  }

  private async resolverPersona(hctPersonId?: string): Promise<{ id: string; tenantId: string } | null> {
    if (!hctPersonId) return null;
    return this.prisma.persona.findFirst({ where: { hctPersonId }, select: { id: true, tenantId: true } });
  }

  /**
   * Cada escuela espeja las puertas de la misma cuenta de Hikvision, así que
   * una puerta puede existir en varias. Se toma la de la escuela del alumno:
   * es la que tiene configurado si es de entrada o de salida.
   */
  private async resolverPuerta(hctResourceId?: string, tenantId?: string): Promise<string | null> {
    if (!hctResourceId) return null;
    const p = await this.prisma.puerta.findFirst({
      where: { hctResourceId, ...(tenantId ? { sitio: { tenantId } } : {}) },
      select: { id: true },
    });
    return p?.id ?? null;
  }
}

/** La base no contesta (P1xxx), se agotó el tiempo del pool (P2024) o Prisma no pudo conectar. */
function baseNoDisponible(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientInitializationError) return true;
  return e instanceof Prisma.PrismaClientKnownRequestError && (/^P1\d{3}$/.test(e.code) || e.code === 'P2024');
}
