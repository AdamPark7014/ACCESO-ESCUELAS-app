import { Inject, Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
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
 */
@Injectable()
export class EventosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventosService.name);
  private handle: { cancelar: () => void } | null = null;
  private corriendo = false;

  /** 500 ms es lo que recomienda la documentación oficial. */
  readonly INTERVALO_MS = 500;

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
      await this.hct.api.suscribirseAMensajes({});
      this.logger.log('Suscrito a mensajes crudos. Sondeando cada 500 ms.');
      this.arrancarSondeo();
    } catch (e) {
      this.logger.error(`No se pudo suscribir: ${(e as Error).message}`);
    }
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
          await this.sondearUnaVez();
        } catch (e) {
          this.logger.warn(`Sondeo falló: ${(e as Error).message}`);
        } finally {
          this.corriendo = false;
        }
      }
      this.handle = this.reloj.programar(() => {
        void tick();
      }, this.INTERVALO_MS);
    };
    this.handle = this.reloj.programar(() => {
      void tick();
    }, this.INTERVALO_MS);
  }

  /** Una pasada de sondeo. Público para tests unitarios. */
  async sondearUnaVez() {
    const res = await this.hct.api.obtenerMensajes({});
    const mensajes = res?.list ?? [];
    if (mensajes.length === 0) return;

    const ids: string[] = [];
    for (const m of mensajes) {
      const id = await this.guardarEvento(m);
      if (id) ids.push(id);
    }

    // Confirmar SIEMPRE, incluso los que no supimos mapear: si no, se
    // reentregan para siempre y el sondeo nunca avanza.
    if (ids.length > 0) {
      await this.hct.api.completarMensajes({ msgIds: ids });
    }
  }

  /** Devuelve el ID de mensaje de HCT para poder confirmarlo. */
  async guardarEvento(mensaje: unknown): Promise<string | null> {
    const m = mensaje as Record<string, unknown> | null;
    const msgId =
      (typeof m?.msgId === 'string' && m.msgId) ||
      (typeof m?.id === 'string' && m.id) ||
      undefined;
    if (!msgId) return null;

    const datos = (m?.data as Record<string, unknown> | undefined) ?? m ?? {};
    const ocurrioEn =
      typeof datos?.eventTime === 'string' || typeof datos?.eventTime === 'number'
        ? new Date(datos.eventTime)
        : this.reloj.ahora();

    try {
      // Find-then-create: el upsert con update:{} no distingue create vs noop,
      // y solo queremos proyectar asistencia en el alta real.
      const existente = await this.prisma.eventoAcceso.findUnique({
        where: { hctEventId: msgId },
        select: { id: true },
      });
      if (existente) return msgId;

      const personaId = await this.resolverPersona(
        typeof datos?.personId === 'string' ? datos.personId : undefined,
      );
      const puertaId = await this.resolverPuerta(
        typeof datos?.doorId === 'string'
          ? datos.doorId
          : typeof datos?.resourceId === 'string'
            ? datos.resourceId
            : undefined,
      );

      const creado = await this.prisma.eventoAcceso.create({
        data: {
          hctEventId: msgId,
          ocurrioEn,
          tipo: typeof datos?.eventType === 'number' ? datos.eventType : null,
          exitoso: datos?.swipeAuthResult !== 2,
          personaNombre: (datos?.personName as string | undefined) ?? null,
          puertaNombre: (datos?.doorName as string | undefined) ?? null,
          personaId,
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
      // Carrera de reentrega (P2002) u otro fallo: el mensaje igual se confirma.
      this.logger.warn(`Evento ${msgId} no se pudo guardar: ${(e as Error).message}`);
    }
    return msgId;
  }

  private async resolverPersona(hctPersonId?: string): Promise<string | null> {
    if (!hctPersonId) return null;
    const p = await this.prisma.persona.findFirst({ where: { hctPersonId } });
    return p?.id ?? null;
  }

  private async resolverPuerta(hctResourceId?: string): Promise<string | null> {
    if (!hctResourceId) return null;
    const p = await this.prisma.puerta.findFirst({ where: { hctResourceId } });
    return p?.id ?? null;
  }
}
