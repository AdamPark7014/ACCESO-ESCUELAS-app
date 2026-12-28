import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BitacoraService } from '../../auditoria/bitacora.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ventanaDeHoy } from '../dominio/zona-escolar';
import { CorreoEnviador } from '../mensajeria/correo';
import { PushEnviador } from '../mensajeria/push';
import type {
  CanalAviso,
  DestinoAviso,
  DispositivoDestino,
  Enviador,
  MensajeAviso,
  ResultadoEnvio,
  TipoAviso,
} from '../mensajeria/puerto';
import { sanearCuerpoNotificacion } from '../mensajeria/sanear-cuerpo';
import { SmsStubEnviador } from '../mensajeria/sms-stub';
import { WhatsAppCloudEnviador } from '../mensajeria/whatsapp-cloud';
import { DispositivosService } from './dispositivos.service';
import { CANALES_POR_OMISION, canalesEfectivos, elegirCanal } from './politica-canal';
import {
  CADUCIDAD_MINUTOS,
  caducaEn,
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
 * La notificación al celular sale siempre que la familia tenga la app: no cuesta
 * por mensaje. Aparte de esa, un aviso se entrega por **un** canal externo, nunca
 * por todos, y hay un tope
 * diario de WhatsApp por plantel (`WHATSAPP_TOPE_DIARIO`). Rebasado el tope se
 * baja al siguiente canal aceptado —normalmente correo— y si no hay, se
 * descarta con el motivo escrito. Sin esto, 200 familias con un aviso diario
 * son 4,000 mensajes de Meta al mes contra $300 anuales por niño.
 */

/** Clave del candado. Constante arbitraria, pero fija: la comparten las réplicas. */
const CLAVE_CANDADO = 728_142_001;

/**
 * Lo que caduca en una hora o decide si una madre sale corriendo a la escuela.
 * Va antes que cualquier otro aviso: mil recordatorios de cobro encolados a las
 * 7:30 no pueden dejar atrás la entrada de los niños.
 */
const TIPOS_URGENTES: TipoAviso[] = ['INASISTENCIA', 'FALTA_A_CLASE', 'ENTRADA', 'SALIDA'];

/** La pasada del cron sigue tomando lotes hasta aquí; la siguiente entra al minuto. */
const DURACION_MAXIMA_PASADA_MS = 50_000;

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
  claveUnica?: string | null;
  /** Cuándo salió la notificación al celular, si ya salió en esta pasada o en una anterior. */
  pushEn: Date | null;
};

type Entrega = { desenlace: Desenlace; canal: CanalAviso; soloPortal: boolean };

export type RelojAvisos = { ahora: () => Date };

@Injectable()
export class DespachadorAvisosService {
  private readonly logger = new Logger(DespachadorAvisosService.name);

  private enPasada = false;

  /** Sobreescribible en pruebas. */
  reloj: RelojAvisos = { ahora: () => new Date() };

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly whatsapp: WhatsAppCloudEnviador,
    private readonly correo: CorreoEnviador,
    private readonly sms: SmsStubEnviador,
    private readonly bitacora: BitacoraService,
    private readonly push: PushEnviador,
    private readonly dispositivos: DispositivosService,
  ) {}

  /**
   * La pasada automática. `AVISOS_DESPACHO_ACTIVO=0` la apaga en esta réplica
   * —no el despacho entero—: la dirección puede seguir forzando una pasada a
   * mano desde el endpoint, y el candado sigue impidiendo que se solapen.
   *
   * Toma lotes hasta vaciar la cola o agotar su tiempo. Con un solo lote de 25
   * por minuto, los 500 niños que entran a la misma hora tardaban más de una
   * hora en avisarse, y el aviso de entrada caduca a los 60 minutos.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async pasada(): Promise<ResumenDespacho> {
    const total: ResumenDespacho = {
      reclamados: 0,
      enviados: 0,
      soloPortal: 0,
      reprogramados: 0,
      fallidos: 0,
      descartados: 0,
    };
    if (String(this.config.get('AVISOS_DESPACHO_ACTIVO', '1')).trim() === '0') {
      return { ...total, omitido: 'apagado' };
    }
    if (this.enPasada) return { ...total, omitido: 'otro-despachador' };

    this.enPasada = true;
    const limite = Date.now() + DURACION_MAXIMA_PASADA_MS;
    try {
      do {
        const r = await this.despachar();
        total.reclamados += r.reclamados;
        total.enviados += r.enviados;
        total.soloPortal += r.soloPortal;
        total.reprogramados += r.reprogramados;
        total.fallidos += r.fallidos;
        total.descartados += r.descartados;
        if (r.omitido && total.reclamados === 0) total.omitido = r.omitido;
        if (r.reclamados === 0) break;
      } while (Date.now() < limite);
      return total;
    } finally {
      this.enPasada = false;
    }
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

    const atender = async (fila: FilaCola): Promise<void> => {
      try {
        // Volver a mirar justo antes de entregar: si mientras tanto la descartaron (p. ej. prefectura aprobó el
        // justificante que la volvía innecesaria), no sale.
        const sigue = await this.prisma.notificacion.findFirst({
          where: { id: fila.id, estado: 'PENDIENTE' },
          select: { id: true },
        });
        if (!sigue) {
          resumen.descartados += 1;
          return;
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
            return;
          }
          this.logger.warn(`Aviso ${fila.id} cambió de estado mientras se entregaba: se deja como está.`);
          resumen.descartados += 1;
          return;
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
    };

    // Varios a la vez: uno por uno, un proveedor lento detiene a todos.
    const pendientes = [...filas];
    const paralelo = Math.min(Math.floor(this.numero('AVISOS_DESPACHO_PARALELO', 5)), pendientes.length);
    await Promise.all(
      Array.from({ length: paralelo }, async () => {
        for (let f = pendientes.shift(); f; f = pendientes.shift()) await atender(f);
      }),
    );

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

        const buscar = async (tipo: { in: TipoAviso[] } | { notIn: TipoAviso[] }, take: number) =>
          (await tx.notificacion.findMany({
            where: {
              estado: 'PENDIENTE',
              enviadaEn: null,
              tipo,
              OR: [{ proximoIntentoEn: null }, { proximoIntentoEn: { lte: ahora } }],
              // Escuela suspendida: sus avisos esperan hasta que se reactive.
              tenant: { activo: true },
            },
            orderBy: { creadoEn: 'asc' },
            take,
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
              claveUnica: true,
              pushEn: true,
            },
          })) as FilaCola[];

        const candidatas = await buscar({ in: TIPOS_URGENTES }, lote);
        if (candidatas.length < lote) {
          candidatas.push(...(await buscar({ notIn: TIPOS_URGENTES }, lote - candidatas.length)));
        }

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

    const [tutores, preferencias, tenants, alumnos, telefonos] = await Promise.all([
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
      this.dispositivos.deTutores(tutorIds),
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
      dichoNoLlego: await this.dichoNoLlego(filas, ventana),
      tutores: new Map(tutores.map((t) => [t.id, t])),
      preferencias: new Map(
        preferencias.map((p) => [`${p.tutorId}|${p.tipo}`, { canales: p.canales as CanalAviso[] }]),
      ),
      planteles: new Map(
        tenants.map((t) => [t.id, t.marcaNombreCorto?.trim() || t.nombre] as const),
      ),
      alumnos: new Map(alumnos.map((a) => [a.id, a.persona?.nombre ?? null] as const)),
      telefonos,
      usoWhatsApp,
      topeWhatsApp: tope,
    };
  }

  /**
   * A quién se le dijo hoy «no llegó» fuera del portal, y de qué hijo. Cuando
   * ese niño por fin entra, el «ya está en la escuela» sale por los canales de
   * la inasistencia: quien se asustó por WhatsApp no tiene por qué abrir el
   * portal para enterarse de que ya llegó.
   */
  private async dichoNoLlego(filas: FilaCola[], ventana: { inicio: Date; fin: Date }): Promise<Set<string>> {
    const entradas = filas.filter((f) => f.tipo === 'ENTRADA' && f.tutorId && f.alumnoId);
    if (entradas.length === 0) return new Set();
    const avisos = await this.prisma.notificacion.findMany({
      where: {
        tipo: 'INASISTENCIA',
        estado: 'ENVIADO',
        canal: { not: 'INAPP' },
        enviadaEn: { gte: ventana.inicio, lt: ventana.fin },
        alumnoId: { in: [...new Set(entradas.map((f) => f.alumnoId!))] },
      },
      select: { tutorId: true, alumnoId: true },
    });
    return new Set(avisos.map((a) => `${a.tutorId}|${a.alumnoId}`));
  }

  private enviadorDe(canal: CanalAviso): Enviador | null {
    if (canal === 'WHATSAPP') return this.whatsapp;
    if (canal === 'CORREO') return this.correo;
    if (canal === 'SMS') return this.sms;
    return null;
  }

  private async entregar(fila: FilaCola, ctx: ContextoLote, ahora: Date): Promise<Entrega> {
    const r = await this.entregarPorCanales(fila, ctx, ahora);
    if (!fila.pushEn) return r;
    // La notificación ya sonó en el celular. Si lo demás salió o se va a reintentar, eso manda; si no quedaba otro
    // canal, falló del todo o caducó, el aviso salió por el celular y así se escribe (con el motivo de lo que falló).
    const { estado, error } = r.desenlace;
    if (estado === 'PENDIENTE' || (estado === 'ENVIADO' && !r.soloPortal)) return r;
    return {
      desenlace: { estado: 'ENVIADO', proximoIntentoEn: null, enviadaEn: fila.pushEn, error },
      canal: 'PUSH',
      soloPortal: false,
    };
  }

  /**
   * La notificación al celular, antes que lo demás. Devuelve el fallo, si lo hubo; el éxito queda en `fila.pushEn`
   * y se escribe ya mismo: si el correo falla o el proceso muere, el reintento no vuelve a hacer sonar el teléfono.
   */
  private async mandarAlCelular(
    fila: FilaCola,
    destino: DestinoAviso,
    mensaje: MensajeAviso,
    ahora: Date,
  ): Promise<ResultadoEnvio | null> {
    if (fila.pushEn || !destino.dispositivos?.length) return null;
    let r: ResultadoEnvio;
    try {
      r = await this.push.enviar(destino, mensaje);
    } catch (err) {
      r = { ok: false, error: String(err).slice(0, 240) };
    }
    const muertos = r.dispositivosMuertos ?? [];
    await this.dispositivos.retirarMuertos(muertos);
    if (r.skipped) return null;
    if (!r.ok) {
      this.logger.warn(`Aviso ${fila.id}: la notificación al celular no salió: ${r.error}`);
      return r;
    }
    fila.pushEn = ahora;
    await this.prisma.notificacion.updateMany({ where: { id: fila.id }, data: { pushEn: ahora } });
    await this.dispositivos.anotarUso(
      destino.dispositivos.map((d) => d.id).filter((id) => !muertos.includes(id)),
      ahora,
    );
    return null;
  }

  private async entregarPorCanales(fila: FilaCola, ctx: ContextoLote, ahora: Date): Promise<Entrega> {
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

    let canales = efectivos.canales;
    if (
      fila.tipo === 'ENTRADA' &&
      efectivos.origen === 'omision' &&
      ctx.dichoNoLlego.has(`${fila.tutorId}|${fila.alumnoId}`)
    ) {
      canales = [...CANALES_POR_OMISION.INASISTENCIA];
    }
    // «Recibimos tu pago» es de tipo COBRO, pero la plantilla de WhatsApp de COBRO dice «hay un cargo
    // pendiente»: por ahí diría lo contrario. Sale por lo demás que la familia aceptó, o por el portal.
    if (fila.claveUnica?.startsWith('pago:')) {
      const sinWhatsApp = canales.filter((c) => c !== 'WHATSAPP');
      canales = sinWhatsApp.length > 0 ? sinWhatsApp : ['INAPP'];
    }

    const destino: DestinoAviso = {
      tutorId: fila.tutorId,
      telefono: tutor.telefono,
      correo: tutor.email,
      nombre: tutor.nombre,
      dispositivos: ctx.telefonos.get(fila.tutorId),
    };
    const mensaje: MensajeAviso = {
      titulo: sanearCuerpoNotificacion(fila.titulo),
      cuerpo: sanearCuerpoNotificacion(fila.cuerpo),
      tipo: fila.tipo,
      alumno: fila.alumnoId ? ctx.alumnos.get(fila.alumnoId) : null,
      plantel: ctx.planteles.get(fila.tenantId) ?? null,
      avisoId: fila.id,
      caducaEn: caducaEn(fila.tipo, fila.creadoEn),
    };

    const resolver = (resultado: ResultadoEnvio, canal: CanalAviso): Entrega => ({
      desenlace: resolverDesenlace({
        tipo: fila.tipo,
        creadoEn: fila.creadoEn,
        intentos: fila.intentos,
        ahora,
        resultado,
      }),
      canal,
      soloPortal: false,
    });
    const falloDelCelular = canales.includes('PUSH')
      ? await this.mandarAlCelular(fila, destino, mensaje, ahora)
      : null;

    const probados: CanalAviso[] = [];
    for (;;) {
      const eleccion = elegirCanal(canales, fila.tipo, {
        tieneTelefono: Boolean((tutor.telefono ?? '').trim()),
        tieneCorreo: Boolean((tutor.email ?? '').includes('@')),
        whatsappDisponible: (ctx.usoWhatsApp.get(fila.tenantId) ?? 0) < ctx.topeWhatsApp,
        yaProbados: probados,
      });

      // Sin otro canal por donde salir, el fallo del celular es el del aviso: se reintenta o queda a la vista.
      if (falloDelCelular && (eleccion.canal === null || eleccion.soloPortal)) return resolver(falloDelCelular, 'PUSH');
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

      // El cupo de WhatsApp se aparta ANTES de mandar: con varios envíos a la
      // vez, contarlo después dejaría pasar más mensajes que el tope.
      if (canal === 'WHATSAPP') this.moverUsoWhatsApp(ctx, fila.tenantId, 1);

      let resultado: ResultadoEnvio;
      try {
        resultado = await enviador.enviar(destino, mensaje);
      } catch (err) {
        // Un adaptador que lanza se trata como fallo temporal.
        resultado = { ok: false, error: String(err).slice(0, 240) };
      }

      if (canal === 'WHATSAPP' && (resultado.skipped || !resultado.ok)) {
        this.moverUsoWhatsApp(ctx, fila.tenantId, -1);
      }

      if (resultado.skipped) {
        // El canal no está contratado en este colegio: se prueba el siguiente.
        probados.push(canal);
        continue;
      }

      return resolver(resultado, canal);
    }
  }

  private moverUsoWhatsApp(ctx: ContextoLote, tenantId: string, cuanto: 1 | -1): void {
    ctx.usoWhatsApp.set(tenantId, (ctx.usoWhatsApp.get(tenantId) ?? 0) + cuanto);
  }
}

type ContextoLote = {
  /** `tutorId|alumnoId` a quienes hoy ya se les dijo «no llegó» fuera del portal. */
  dichoNoLlego: Set<string>;
  tutores: Map<string, { id: string; nombre: string; email: string; telefono: string | null }>;
  preferencias: Map<string, { canales: CanalAviso[] }>;
  planteles: Map<string, string>;
  alumnos: Map<string, string | null>;
  /** Los celulares de cada tutor con la app y sesión. */
  telefonos: Map<string, DispositivoDestino[]>;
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
