import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BitacoraService } from '../../auditoria/bitacora.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ventanaDeHoy } from '../dominio/zona-escolar';
import { CorreoEnviador } from '../mensajeria/correo';
import type {
  CanalAviso,
  DestinoAviso,
  Enviador,
  MensajeAviso,
  ResultadoEnvio,
  TipoAviso,
} from '../mensajeria/puerto';
import { sanearCuerpoNotificacion } from '../mensajeria/sanear-cuerpo';
import { SmsStubEnviador } from '../mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from '../mensajeria/whatsapp-cloud';
import { canalesEfectivos, elegirCanal } from './politica-canal';
import {
  CADUCIDAD_MINUTOS,
  estaCaducado,
  resolverDesenlace,
  type Desenlace,
} from './politica-reintento';

/**
 * El despachador de avisos.
 *
 * ── Qué resuelve ───────────────────────────────────────────────────────────
 * Hasta ahora `Notificacion.error` era una columna que nadie leía: un aviso
 * que fallaba era un aviso que no existió. Esto lo convierte en una cola: cada
 * minuto toma lo PENDIENTE cuyo `proximoIntentoEn` ya venció, lo entrega por
 * el canal que la familia aceptó, y escribe el desenlace.
 *
 * ── El contrato con quien produce los avisos ───────────────────────────────
 * Nadie llama a este servicio para mandar algo. **Se escriben filas de
 * `Notificacion` en estado PENDIENTE y este trabajo las recoge**, las haya
 * creado `NotificacionesService` o cualquier otro módulo (la detección de
 * inasistencias, por ejemplo). Quien encola no necesita saber nada de canales,
 * de plantillas de Meta ni de reintentos; le basta con dejar la fila. El
 * `canal` que traiga la fila es una sugerencia: el despachador lo resuelve
 * contra la preferencia del tutor y lo sobreescribe con el canal por el que de
 * verdad salió.
 *
 * ── Que no salga dos veces ─────────────────────────────────────────────────
 * Tres candados, en capas, porque cada uno tapa un agujero distinto:
 *
 * 1. **`pg_try_advisory_xact_lock`** al reclamar el lote. Es un candado del
 *    servidor de Postgres, no del proceso: si hay tres réplicas de la API, las
 *    otras dos ven `false` y se van sin hacer nada. Es `xact` —de transacción—
 *    a propósito: se suelta solo al terminar la transacción, así que una
 *    réplica que se muera a media pasada no deja la cola trabada para siempre.
 *    Un `pg_advisory_lock` de sesión no serviría: Prisma agrupa conexiones y
 *    la liberación podría irse por otra conexión distinta de la que lo tomó.
 * 2. **Reclamo condicional fila por fila** (`updateMany` con `intentos` en el
 *    `where`). Es un compara-y-cambia: si otro proceso ya tocó la fila, el
 *    `count` vuelve 0 y esta pasada la deja en paz. Funciona aunque el candado
 *    de arriba no estuviera.
 * 3. **Arrendamiento**: al reclamar se empuja `proximoIntentoEn` unos minutos
 *    al futuro. Mientras se entrega, la fila no vuelve a ser candidata. Si el
 *    proceso muere entre el envío y el guardado, la fila revive al vencer el
 *    arrendamiento — la garantía es «al menos una vez», y por eso existe
 *    `claveUnica`: el productor no duplica avisos aunque el despachador
 *    reintente.
 *
 * ── Que no cueste una fortuna ──────────────────────────────────────────────
 * Un aviso se entrega por **un** canal externo, nunca por todos, y hay un tope
 * diario de WhatsApp por plantel (`WHATSAPP_TOPE_DIARIO`). Rebasado el tope se
 * baja al siguiente canal aceptado —normalmente correo— y si no hay, se
 * descarta con el motivo escrito. Sin esto, 200 familias con un aviso diario
 * son 4,000 mensajes de Meta al mes contra $300 anuales por niño.
 */

/** Clave del candado. Constante arbitraria, pero fija: la comparten las réplicas. */
const CLAVE_CANDADO = 728_142_001;

export type ResumenDespacho = {
  reclamados: number;
  enviados: number;
  soloPortal: number;
  reprogramados: number;
  fallidos: number;
  descartados: number;
  /** Presente cuando la pasada no hizo nada y hay que decir por qué. */
  omitido?: 'apagado' | 'otro-despachador';
};

type FilaCola = {
  id: string;
  tenantId: string;
  /** Null cuando el aviso es para la cuenta de un alumno (`alumnoDestinoId`): solo portal. */
  tutorId: string | null;
  alumnoDestinoId: string | null;
  tipo: TipoAviso;
  titulo: string;
  cuerpo: string;
  creadoEn: Date;
  intentos: number;
  alumnoId: string | null;
};

export type RelojAvisos = { ahora: () => Date };

@Injectable()
export class DespachadorAvisosService {
  private readonly logger = new Logger(DespachadorAvisosService.name);

  /** Sobreescribible en pruebas. */
  reloj: RelojAvisos = { ahora: () => new Date() };

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly whatsapp: WhatsAppCloudEnviador,
    private readonly correo: CorreoEnviador,
    private readonly sms: SmsStubEnviador,
    private readonly bitacora: BitacoraService,
  ) {}

  /**
   * La pasada automática. `AVISOS_DESPACHO_ACTIVO=0` la apaga en esta réplica
   * —no el despacho entero—: la dirección puede seguir forzando una pasada a
   * mano desde el endpoint, y el candado sigue impidiendo que se solapen.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async pasada(): Promise<ResumenDespacho> {
    if (String(this.config.get('AVISOS_DESPACHO_ACTIVO', '1')).trim() === '0') {
      return {
        reclamados: 0,
        enviados: 0,
        soloPortal: 0,
        reprogramados: 0,
        fallidos: 0,
        descartados: 0,
        omitido: 'apagado',
      };
    }
    return this.despachar();
  }

  private numero(clave: string, omision: number): number {
    const v = Number(this.config.get(clave, omision));
    return Number.isFinite(v) && v > 0 ? v : omision;
  }

  async despachar(opciones: { lote?: number } = {}): Promise<ResumenDespacho> {
    const vacio: ResumenDespacho = {
      reclamados: 0,
      enviados: 0,
      soloPortal: 0,
      reprogramados: 0,
      fallidos: 0,
      descartados: 0,
    };

    const ahora = this.reloj.ahora();
    const lote = opciones.lote ?? this.numero('AVISOS_DESPACHO_LOTE', 25);
    const filas = await this.reclamar(lote, ahora);
    if (filas === null) return { ...vacio, omitido: 'otro-despachador' };
    if (filas.length === 0) return vacio;

    const contexto = await this.cargarContexto(filas, ahora);
    const resumen: ResumenDespacho = { ...vacio, reclamados: filas.length };

    for (const fila of filas) {
      try {
        // Volver a mirar justo antes de entregar: si mientras tanto la descartaron (p. ej. prefectura aprobó el
        // justificante que la volvía innecesaria), no sale.
        const sigue = await this.prisma.notificacion.findFirst({
          where: { id: fila.id, estado: 'PENDIENTE' },
          select: { id: true },
        });
        if (!sigue) {
          resumen.descartados += 1;
          continue;
        }
        const { desenlace, canal, soloPortal } = await this.entregar(fila, contexto, ahora);
        // El desenlace solo se escribe si sigue PENDIENTE: un aviso descartado en el camino no se pisa con
        // ENVIADO/FALLIDO ni se resucita con una reprogramación (y la dirección no lo «reintenta» después).
        const { count } = await this.prisma.notificacion.updateMany({
          where: { id: fila.id, estado: 'PENDIENTE' },
          data: {
            canal,
            estado: desenlace.estado,
            enviadaEn: desenlace.enviadaEn,
            proximoIntentoEn: desenlace.proximoIntentoEn,
            error: desenlace.error,
          },
        });
        if (count === 0) {
          // Lo descartaron (prefectura aprobó el justificante) en el hueco entre mirar la fila y entregar. Si el aviso
          // ya salió, la bitácora dice la verdad: ENVIADO y contado como enviado, no «descartado» con el mensaje fuera.
          if (desenlace.estado === 'ENVIADO') {
            await this.prisma.notificacion.updateMany({
              where: { id: fila.id, estado: 'DESCARTADO' },
              data: { canal, estado: 'ENVIADO', enviadaEn: desenlace.enviadaEn, error: null },
            });
            this.logger.warn(`Aviso ${fila.id} salió justo cuando lo descartaban: se deja como ENVIADO.`);
            resumen.enviados += 1;
            if (soloPortal) resumen.soloPortal += 1;
            continue;
          }
          this.logger.warn(`Aviso ${fila.id} cambió de estado mientras se entregaba: se deja como está.`);
          resumen.descartados += 1;
          continue;
        }
        if (desenlace.estado === 'ENVIADO') {
          resumen.enviados += 1;
          if (soloPortal) resumen.soloPortal += 1;
        } else if (desenlace.estado === 'PENDIENTE') resumen.reprogramados += 1;
        else if (desenlace.estado === 'FALLIDO') resumen.fallidos += 1;
        else resumen.descartados += 1;
      } catch (err) {
        // Que una fila reviente no puede tumbar la pasada entera: el
        // arrendamiento la devolverá a la cola dentro de unos minutos.
        this.logger.warn(`Aviso ${fila.id} no se pudo despachar: ${String(err)}`);
      }
    }

    if (resumen.reclamados > 0) {
      await this.bitacora
        .registrar({
          accion: 'avisos.despacho',
          metodo: 'CRON',
          ruta: '(programado)',
          exito: resumen.fallidos === 0,
          codigo: 200,
          duracionMs: Date.now() - ahora.getTime(),
          // Conteos, nunca cuerpos ni destinatarios.
          detalle: { ...resumen },
        })
        .catch((e: unknown) => {
          this.logger.warn(`No se registró el despacho en bitácora: ${String(e)}`);
        });
    }

    return resumen;
  }

  /**
   * Reclama un lote bajo candado. Devuelve `null` si otra instancia lo tiene.
   *
   * El filtro `enviadaEn: null` no es decorativo: las filas anteriores a la
   * migración de la cola quedaron con `estado = PENDIENTE` (el valor por
   * omisión de la columna nueva) aunque ya se habían entregado. Sin ese filtro
   * la primera pasada les volvería a mandar a las familias avisos de hace
   * semanas.
   */
  private async reclamar(lote: number, ahora: Date): Promise<FilaCola[] | null> {
    const arrendamientoMs = this.numero('AVISOS_ARRENDAMIENTO_MIN', 5) * 60_000;
    const hasta = new Date(ahora.getTime() + arrendamientoMs);

    return this.prisma.$transaction(
      async (tx) => {
        const candado = await tx.$queryRawUnsafe<{ ok: boolean }[]>(
          `SELECT pg_try_advisory_xact_lock(${CLAVE_CANDADO}) AS ok`,
        );
        if (!candado?.[0]?.ok) return null;

        const candidatas = (await tx.notificacion.findMany({
          where: {
            estado: 'PENDIENTE',
            enviadaEn: null,
            OR: [{ proximoIntentoEn: null }, { proximoIntentoEn: { lte: ahora } }],
            // Escuela suspendida: sus avisos esperan hasta que se reactive.
            tenant: { activo: true },
          },
          orderBy: { creadoEn: 'asc' },
          take: lote,
          select: {
            id: true,
            tenantId: true,
            tutorId: true,
            alumnoDestinoId: true,
            tipo: true,
            titulo: true,
            cuerpo: true,
            creadoEn: true,
            intentos: true,
            alumnoId: true,
          },
        })) as FilaCola[];

        const reclamadas: FilaCola[] = [];
        for (const c of candidatas) {
          // Compara-y-cambia: si `intentos` ya no es el que leímos, alguien más
          // se la llevó y esta pasada no la toca.
          const { count } = await tx.notificacion.updateMany({
            where: { id: c.id, estado: 'PENDIENTE', intentos: c.intentos, enviadaEn: null },
            data: { intentos: c.intentos + 1, proximoIntentoEn: hasta },
          });
          if (count === 1) reclamadas.push({ ...c, intentos: c.intentos + 1 });
        }
        return reclamadas;
      },
      { timeout: 20_000 },
    );
  }

  private async cargarContexto(filas: FilaCola[], ahora: Date): Promise<ContextoLote> {
    const tutorIds = [...new Set(filas.map((f) => f.tutorId).filter(esTexto))];
    const tenantIds = [...new Set(filas.map((f) => f.tenantId))];
    const alumnoIds = [...new Set(filas.map((f) => f.alumnoId).filter(esTexto))];

    const [tutores, preferencias, tenants, alumnos] = await Promise.all([
      this.prisma.tutor.findMany({
        where: { id: { in: tutorIds } },
        select: { id: true, nombre: true, email: true, telefono: true },
      }),
      this.prisma.preferenciaDeAviso.findMany({
        where: { tutorId: { in: tutorIds } },
        select: { tutorId: true, tipo: true, canales: true },
      }),
      this.prisma.tenant.findMany({
        where: { id: { in: tenantIds } },
        select: { id: true, nombre: true, marcaNombreCorto: true },
      }),
      alumnoIds.length
        ? this.prisma.alumno.findMany({
            where: { id: { in: alumnoIds } },
            select: { id: true, persona: { select: { nombre: true } } },
          })
        : Promise.resolve([]),
    ]);

    // Tope diario de WhatsApp: se cuenta lo ya entregado hoy, en la zona del
    // colegio (no en la de Greenwich; ver `dominio/zona-escolar.ts`).
    const ventana = ventanaDeHoy({ ahora });
    const tope = this.numero('WHATSAPP_TOPE_DIARIO', 200);
    const usoWhatsApp = new Map<string, number>();
    for (const tenantId of tenantIds) {
      const usados = await this.prisma.notificacion.count({
        where: {
          tenantId,
          canal: 'WHATSAPP',
          enviadaEn: { gte: ventana.inicio, lt: ventana.fin },
        },
      });
      usoWhatsApp.set(tenantId, usados);
    }

    return {
      tutores: new Map(tutores.map((t) => [t.id, t])),
      preferencias: new Map(
        preferencias.map((p) => [`${p.tutorId}|${p.tipo}`, { canales: p.canales as CanalAviso[] }]),
      ),
      planteles: new Map(
        tenants.map((t) => [t.id, t.marcaNombreCorto?.trim() || t.nombre] as const),
      ),
      alumnos: new Map(alumnos.map((a) => [a.id, a.persona?.nombre ?? null] as const)),
      usoWhatsApp,
      topeWhatsApp: tope,
    };
  }

  private enviadorDe(canal: CanalAviso): Enviador | null {
    if (canal === 'WHATSAPP') return this.whatsapp;
    if (canal === 'CORREO') return this.correo;
    if (canal === 'SMS') return this.sms;
    return null;
  }

  private async entregar(
    fila: FilaCola,
    ctx: ContextoLote,
    ahora: Date,
  ): Promise<{ desenlace: Desenlace; canal: CanalAviso; soloPortal: boolean }> {
    const descartar = (motivo: string, canal: CanalAviso = 'INAPP') => ({
      desenlace: {
        estado: 'DESCARTADO' as const,
        proximoIntentoEn: null,
        enviadaEn: null,
        error: motivo.slice(0, 500),
      },
      canal,
      soloPortal: false,
    });

    // Caducidad primero: un aviso viejo no se entrega ni se reintenta.
    if (estaCaducado(fila.tipo, fila.creadoEn, ahora)) {
      return descartar(
        `Caducó sin entregarse: ${fila.tipo} vence a los ${minutosDeVida(fila)} min de creado.`,
      );
    }

    // Un aviso para la cuenta de un alumno (A-01): solo existe en su portal. No hay tutor, ni preferencias
    // de canal, ni WhatsApp ni correo: la fila es el aviso, luego ya está entregado.
    if (!fila.tutorId) {
      return {
        desenlace: { estado: 'ENVIADO' as const, proximoIntentoEn: null, enviadaEn: ahora, error: null },
        canal: 'INAPP' as CanalAviso,
        soloPortal: true,
      };
    }

    const tutor = ctx.tutores.get(fila.tutorId);
    if (!tutor) {
      return descartar('El tutor ya no existe en el expediente.');
    }

    const efectivos = canalesEfectivos({
      tipo: fila.tipo,
      preferencia: ctx.preferencias.get(`${fila.tutorId}|${fila.tipo}`) ?? null,
    });
    if (efectivos.bajaVoluntaria) {
      return descartar(`El tutor desactivó los avisos de tipo ${fila.tipo} en sus preferencias.`);
    }

    const destino: DestinoAviso = {
      tutorId: fila.tutorId,
      telefono: tutor.telefono,
      correo: tutor.email,
      nombre: tutor.nombre,
    };
    const mensaje: MensajeAviso = {
      titulo: sanearCuerpoNotificacion(fila.titulo),
      cuerpo: sanearCuerpoNotificacion(fila.cuerpo),
      tipo: fila.tipo,
      alumno: fila.alumnoId ? ctx.alumnos.get(fila.alumnoId) : null,
      plantel: ctx.planteles.get(fila.tenantId) ?? null,
    };

    const probados: CanalAviso[] = [];
    for (;;) {
      const eleccion = elegirCanal(efectivos.canales, fila.tipo, {
        tieneTelefono: Boolean((tutor.telefono ?? '').trim()),
        tieneCorreo: Boolean((tutor.email ?? '').includes('@')),
        whatsappDisponible: (ctx.usoWhatsApp.get(fila.tenantId) ?? 0) < ctx.topeWhatsApp,
        yaProbados: probados,
      });

      if (eleccion.canal === null) return descartar(eleccion.motivo);

      if ('soloPortal' in eleccion && eleccion.soloPortal) {
        // Basta con el portal: la fila existe, luego el aviso está entregado.
        return {
          desenlace: {
            estado: 'ENVIADO',
            proximoIntentoEn: null,
            enviadaEn: ahora,
            error: null,
          },
          canal: 'INAPP',
          soloPortal: true,
        };
      }

      const canal = eleccion.canal;
      const enviador = this.enviadorDe(canal);
      if (!enviador) {
        probados.push(canal);
        continue;
      }

      let resultado: ResultadoEnvio;
      try {
        resultado = await enviador.enviar(destino, mensaje);
      } catch (err) {
        // Un adaptador que lanza se trata como fallo temporal.
        resultado = { ok: false, error: String(err).slice(0, 240) };
      }

      if (resultado.skipped) {
        // El canal no está contratado en este colegio: se prueba el siguiente.
        probados.push(canal);
        continue;
      }

      if (resultado.ok && canal === 'WHATSAPP') {
        ctx.usoWhatsApp.set(fila.tenantId, (ctx.usoWhatsApp.get(fila.tenantId) ?? 0) + 1);
      }

      return {
        desenlace: resolverDesenlace({
          tipo: fila.tipo,
          creadoEn: fila.creadoEn,
          intentos: fila.intentos,
          ahora,
          resultado,
        }),
        canal,
        soloPortal: false,
      };
    }
  }
}

type ContextoLote = {
  tutores: Map<string, { id: string; nombre: string; email: string; telefono: string | null }>;
  preferencias: Map<string, { canales: CanalAviso[] }>;
  planteles: Map<string, string>;
  alumnos: Map<string, string | null>;
  usoWhatsApp: Map<string, number>;
  topeWhatsApp: number;
};

function esTexto(v: string | null): v is string {
  return typeof v === 'string' && v.length > 0;
}

function minutosDeVida(fila: FilaCola): number {
  // Solo para el texto del error; la política vive en politica-reintento.ts.
  return CADUCIDAD_MINUTOS[fila.tipo];
}
