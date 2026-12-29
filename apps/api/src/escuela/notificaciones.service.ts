import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { mensajeAccesoAlumno, mensajeAccesoManual, tipoDesdeSentido } from './mensajeria/plantilla-acceso';
import type { CanalAviso, TipoAviso } from './mensajeria/puerto';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import type { DestinoAviso } from '@escuela/dominio';
import { refDeAviso, type RefAviso } from './dominio/avisos-academicos';
import { claveDeInasistencia } from './dominio/inasistencia';
import { fechaEnZona, zonaEscolar } from './dominio/zona-escolar';
import { CADUCIDAD_MINUTOS } from './avisos/politica-reintento';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { alcanceParaListar, dondeAlumno } from './alcance-direccion';

type RelacionAviso = {
  puedeConsentir: boolean;
  tutor: { id: string; telefono: string | null };
};

/**
 * A quién va el aviso: a un tutor (la familia) o al alumno con cuenta propia, uno solo. La base lo
 * exige con un CHECK (`Notificacion_un_destinatario`); aquí el tipo lo vuelve un error de compilación.
 */
export type DestinatarioAviso =
  | { tutorId: string; alumnoDestinoId?: undefined }
  | { alumnoDestinoId: string; tutorId?: undefined };

export type ParamsEncolar = DestinatarioAviso & {
  tenantId: string;
  tipo: TipoAviso;
  titulo: string;
  cuerpo: string;
  /** Ya no se usa para enviar: el despachador lo lee del expediente del tutor. */
  telefono?: string | null;
  /** De qué alumno habla el aviso, si habla de uno. */
  alumnoId?: string | null;
  /** El comunicado al que lleva el aviso (tipo COMUNICADO): abre el registro exacto. */
  comunicadoId?: string | null;
  /** La conversación a la que lleva el aviso (tipo MENSAJE): abre la conversación exacta. */
  conversacionId?: string | null;
  /**
   * Llave de idempotencia, única por inquilino. Con ella, dos ejecuciones del
   * mismo trabajo programado —o un reintento del productor— no mandan el aviso
   * dos veces. Ejemplo: `inasistencia:<alumnoId>:2026-09-07`.
   */
  claveUnica?: string | null;
  /**
   * Canal sugerido. Es solo una pista: el despachador lo resuelve contra la
   * preferencia del tutor y lo sobreescribe con el canal por el que salió.
   */
  canal?: CanalAviso;
};

/**
 * El servicio único de avisos.
 *
 * ── Qué cambió y por qué ───────────────────────────────────────────────────
 * Antes, `crear()` mandaba por WhatsApp en la misma llamada que registraba la
 * notificación, y si Meta devolvía un 500 se guardaba el texto del error en
 * una columna que nadie volvía a mirar. Un aviso que falla es un aviso que no
 * existió y una familia que nunca se enteró.
 *
 * Ahora este servicio **solo encola**: escribe una fila de `Notificacion` en
 * estado PENDIENTE y se acaba su trabajo. Quien entrega es
 * `avisos/despachador.service.ts`, cada minuto, con reintentos, caducidad,
 * preferencia de canal y tope de gasto. Eso tiene tres consecuencias buenas:
 *
 * 1. Nadie pierde un aviso porque un tercero se cayó tres segundos.
 * 2. Cualquier módulo puede producir avisos escribiendo filas PENDIENTE, sin
 *    depender de esta clase ni de ninguna otra. **La cola es el contrato.**
 * 3. Un aviso deja UNA fila, no dos. Antes se creaba una fila INAPP y otra
 *    WHATSAPP con el mismo texto, y la familia veía el aviso duplicado en el
 *    portal. La fila es el aviso; `canal` dice por dónde salió.
 */
@Injectable()
export class NotificacionesService {
  private readonly logger = new Logger(NotificacionesService.name);

  /** Sobrescribible en pruebas. */
  ahora: () => Date = () => new Date();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lo que ve la familia en el portal.
   *
   * Se ocultan los DESCARTADO: son avisos que el sistema decidió no entregar
   * —el tutor se dio de baja de ese tipo, o el aviso caducó—. Enseñarlos sería
   * decirle «te avisamos» a quien pidió que no le avisáramos. Quedan en la
   * tabla para la dirección, que sí necesita saber qué no salió y por qué.
   */
  async listarDeTutor(tenantId: string, tutorId: string) {
    const filas = await this.prisma.notificacion.findMany({
      where: { tenantId, tutorId, estado: { not: 'DESCARTADO' } },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
    const destinos = await this.destinosDe(tenantId, filas);
    return filas.map((f) => ({ ...f, destino: destinos.get(f.id) ?? null }));
  }

  /**
   * A QUÉ registro lleva cada aviso académico (A-01): la tarea, la calificación
   * o la boleta exactas. La llave de idempotencia ya los nombra
   * (`tarea:<id>:…`, `calificacion:<entrega>:…`, `boleta:<id>:…`); aquí se
   * resuelven a los ids que la pantalla necesita, en una consulta por tipo y no
   * una por aviso. Es solo lectura y de mejor esfuerzo: si algo falla, la lista
   * sale igual y esos avisos no llevan botón.
   */
  private async destinosDe(
    tenantId: string,
    filas: Array<{
      id: string;
      claveUnica: string | null;
      comunicadoId?: string | null;
      conversacionId?: string | null;
    }>,
  ): Promise<Map<string, DestinoAviso>> {
    const refs = new Map<string, RefAviso>();
    const salida = new Map<string, DestinoAviso>();
    for (const f of filas) {
      // Comunicados y mensajes directos llevan su registro en una columna propia: no hay nada que resolver.
      if (f.comunicadoId) {
        salida.set(f.id, { tipo: 'COMUNICADO', comunicadoId: f.comunicadoId });
        continue;
      }
      if (f.conversacionId) {
        salida.set(f.id, { tipo: 'CONVERSACION', conversacionId: f.conversacionId });
        continue;
      }
      const ref = refDeAviso(f.claveUnica);
      if (ref) refs.set(f.id, ref);
    }
    if (refs.size === 0) return salida;

    const ids = (tipo: RefAviso['tipo']) => [
      ...new Set([...refs.values()].filter((r) => r.tipo === tipo).map((r) => r.id)),
    ];
    try {
      const [tareas, mensajes, entregas, boletas] = await Promise.all([
        ids('TAREA').length
          ? this.prisma.tarea.findMany({
              where: { id: { in: ids('TAREA') }, curso: { tenantId } },
              select: { id: true, cursoId: true },
            })
          : [],
        ids('MENSAJE').length
          ? this.prisma.comentarioPrivado.findMany({
              where: { id: { in: ids('MENSAJE') }, tenantId },
              select: { id: true, tareaId: true, tarea: { select: { cursoId: true } } },
            })
          : [],
        ids('CALIFICACION').length
          ? this.prisma.entrega.findMany({
              where: { id: { in: ids('CALIFICACION') }, tarea: { curso: { tenantId } } },
              select: { id: true, alumnoId: true, tareaId: true, tarea: { select: { cursoId: true } } },
            })
          : [],
        ids('BOLETA').length
          ? this.prisma.boleta.findMany({
              where: { id: { in: ids('BOLETA') }, tenantId },
              select: { id: true, alumnoId: true },
            })
          : [],
      ]);
      const tareaPorId = new Map(tareas.map((t) => [t.id, t]));
      const mensajePorId = new Map(mensajes.map((m) => [m.id, m]));
      const entregaPorId = new Map(entregas.map((e) => [e.id, e]));
      const boletaPorId = new Map(boletas.map((b) => [b.id, b]));

      for (const [avisoId, ref] of refs) {
        if (ref.tipo === 'TAREA') {
          const t = tareaPorId.get(ref.id);
          if (t) salida.set(avisoId, { tipo: 'TAREA', cursoId: t.cursoId, tareaId: t.id, mensaje: false });
        } else if (ref.tipo === 'MENSAJE') {
          const m = mensajePorId.get(ref.id);
          if (m) {
            salida.set(avisoId, {
              tipo: 'TAREA',
              cursoId: m.tarea.cursoId,
              tareaId: m.tareaId,
              mensaje: true,
            });
          }
        } else if (ref.tipo === 'CALIFICACION') {
          const e = entregaPorId.get(ref.id);
          if (e) {
            salida.set(avisoId, {
              tipo: 'CALIFICACION',
              alumnoId: e.alumnoId,
              cursoId: e.tarea.cursoId,
              tareaId: e.tareaId,
            });
          }
        } else {
          const b = boletaPorId.get(ref.id);
          if (b) salida.set(avisoId, { tipo: 'BOLETA', boletaId: b.id, alumnoId: b.alumnoId });
        }
      }
    } catch (e) {
      this.logger.warn(`No se pudo resolver el destino de los avisos: ${(e as Error).message}`);
      // Se pierden los destinos que necesitaban la base; los de comunicado y conversación no la necesitaban.
      for (const [avisoId] of refs) salida.delete(avisoId);
    }
    return salida;
  }

  /**
   * Lo que ve el alumno en «Mis avisos» (A-01, mitad del alumno): los de su cuenta, no los de su familia.
   * Las filas de un alumno nunca pasan por un canal externo, así que no hay DESCARTADO por preferencia;
   * el filtro se queda igual por si el despachador descarta uno (caducidad).
   */
  async listarDeAlumno(tenantId: string, alumnoId: string) {
    const filas = await this.prisma.notificacion.findMany({
      where: { tenantId, alumnoDestinoId: alumnoId, estado: { not: 'DESCARTADO' } },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
    const destinos = await this.destinosDe(tenantId, filas);
    return filas.map((f) => ({ ...f, destino: destinos.get(f.id) ?? null }));
  }

  /** Marca leído un aviso del alumno. Uno ajeno (de un compañero o de un tutor) es un 404. */
  async marcarLeidaDeAlumno(tenantId: string, alumnoId: string, notificacionId: string) {
    const n = await this.prisma.notificacion.findFirst({
      where: { id: notificacionId, tenantId, alumnoDestinoId: alumnoId },
    });
    if (!n) throw new NotFoundException('Notificación no encontrada');
    return this.prisma.notificacion.update({
      where: { id: n.id },
      data: { leidaEn: n.leidaEn ?? new Date() },
    });
  }

  async marcarLeida(tenantId: string, tutorId: string, notificacionId: string) {
    const n = await this.prisma.notificacion.findFirst({
      where: { id: notificacionId, tenantId, tutorId },
    });
    if (!n) throw new NotFoundException('Notificación no encontrada');
    return this.prisma.notificacion.update({
      where: { id: n.id },
      data: { leidaEn: n.leidaEn ?? new Date() },
    });
  }

  /**
   * Mete un aviso en la cola. Devuelve la fila y si ya existía.
   *
   * La idempotencia se apoya en el índice único `(tenantId, claveUnica)` de la
   * base, no en un `findFirst` previo: dos procesos que encolan a la vez el
   * mismo aviso chocan en el índice y solo uno gana. Comprobar antes de
   * insertar dejaría la carrera abierta.
   */
  async encolar(params: ParamsEncolar) {
    const cuerpo = sanearCuerpoNotificacion(params.cuerpo);
    const titulo = sanearCuerpoNotificacion(params.titulo);
    const clave = params.claveUnica?.trim() || null;

    // Uno y solo uno: la base lo exige con un CHECK, pero un error claro aquí vale más que un 500.
    if (Boolean(params.tutorId) === Boolean(params.alumnoDestinoId)) {
      throw new BadRequestException('Un aviso va a un tutor o a un alumno, no a los dos ni a ninguno.');
    }

    const datos = {
      tenantId: params.tenantId,
      tutorId: params.tutorId ?? null,
      alumnoDestinoId: params.alumnoDestinoId ?? null,
      // Pista, no decisión: el despachador la sobreescribe con el canal real.
      canal: params.canal ?? ('INAPP' as CanalAviso),
      tipo: params.tipo,
      titulo,
      cuerpo,
      alumnoId: params.alumnoId ?? null,
      comunicadoId: params.comunicadoId ?? null,
      conversacionId: params.conversacionId ?? null,
      claveUnica: clave,
      estado: 'PENDIENTE' as const,
      intentos: 0,
      // Elegible en la siguiente pasada del despachador.
      proximoIntentoEn: new Date(),
    };

    try {
      const aviso = await this.prisma.notificacion.create({ data: datos });
      return { aviso, duplicado: false };
    } catch (err) {
      if (clave && esChoqueDeUnico(err)) {
        const existente = await this.prisma.notificacion.findFirst({
          where: { tenantId: params.tenantId, claveUnica: clave },
        });
        if (existente) return { aviso: existente, duplicado: true };
      }
      throw err;
    }
  }

  /**
   * Compatibilidad: la firma de siempre. Devuelve la fila encolada.
   *
   * Lo que cambió por dentro: ya NO manda nada en esta llamada. El envío lo
   * hace el despachador. Quien necesite saber si el aviso era duplicado, que
   * use `encolar`.
   */
  async crear(params: ParamsEncolar) {
    const { aviso } = await this.encolar(params);
    return aviso;
  }

  /**
   * Avisos de bienvenida/recordatorio a todos los tutores del plantel.
   *
   * Idempotente por tutor: llamarlo dos veces no le manda dos recordatorios a
   * la misma madre. Antes sí lo hacía.
   */
  async sembrarRecordatoriosOnboarding(tenantId: string) {
    const tutores = await this.prisma.tutor.findMany({
      where: { tenantId },
      select: { id: true, telefono: true },
    });
    let enviados = 0;
    let omitidos = 0;
    for (const t of tutores) {
      const { duplicado } = await this.encolar({
        tenantId,
        tutorId: t.id,
        telefono: t.telefono,
        tipo: 'CONSENTIMIENTO',
        claveUnica: `onboarding:${t.id}`,
        titulo: 'Recordatorio: portal familia',
        cuerpo:
          'Revisa el portal familia: consentimiento facial de tus hijos, avisos de acceso y cargos pendientes. Este mensaje no incluye credenciales de Hikvision.',
      });
      if (duplicado) omitidos++;
      else enviados++;
    }
    return { enviados, omitidos };
  }

  /**
   * Aviso de entrada o salida del plantel.
   *
   * La clave de idempotencia usa el alumno y el minuto del paso: dos lecturas
   * del mismo niño en el mismo minuto no mandan dos avisos, y dos hermanos que
   * entran juntos sí mandan uno cada uno.
   *
   * Un paso viejo (lecturas que llegaron tarde por un corte) no se avisa: «ya
   * está en la escuela» tres horas después confunde. La excepción es la familia
   * a la que ya se le dijo «no llegó»: a ella siempre se le corrige.
   */
  async avisarAcceso(params: {
    tenantId: string;
    nombreAlumno: string;
    ocurrioEn: Date;
    sentido?: string | null;
    relaciones: RelacionAviso[];
    /** Opcional y aditivo: si se pasa, el aviso queda ligado al expediente. */
    alumnoId: string;
    /** El paso lo registró una persona (pase de lista a mano), no el torniquete: el texto lo dice. */
    registroManual?: boolean;
  }) {
    const destinos = tutoresDestino(params.relaciones);
    const tipo = tipoDesdeSentido(params.sentido);
    const minutosDesdeElPaso = (this.ahora().getTime() - params.ocurrioEn.getTime()) / 60_000;
    if (
      minutosDesdeElPaso > CADUCIDAD_MINUTOS[tipo] &&
      !(await this.yaSeDijoNoLlego(params.tenantId, params.alumnoId, params.ocurrioEn))
    ) {
      return;
    }

    const { titulo, cuerpo } = params.registroManual
      ? mensajeAccesoManual(params.nombreAlumno, params.ocurrioEn, tipo)
      : mensajeAccesoAlumno(
          params.nombreAlumno,
          params.ocurrioEn,
          tipo,
          params.sentido === 'ENTRADA' || params.sentido === 'SALIDA',
        );
    const minuto = params.ocurrioEn.toISOString().slice(0, 16);

    for (const tutor of destinos) {
      try {
        await this.encolar({
          tenantId: params.tenantId,
          tutorId: tutor.id,
          telefono: tutor.telefono,
          tipo,
          titulo,
          cuerpo,
          alumnoId: params.alumnoId,
          claveUnica: `acceso:${tutor.id}:${params.alumnoId}:${tipo}:${minuto}`,
        });
      } catch (err) {
        this.logger.warn(
          `No se pudo encolar el aviso al tutor ${tutor.id} (el marcaje ya quedó): ${String(err)}`,
        );
      }
    }
  }

  private async yaSeDijoNoLlego(tenantId: string, alumnoId: string, cuando: Date): Promise<boolean> {
    const aviso = await this.prisma.notificacion.findFirst({
      where: {
        tenantId,
        claveUnica: claveDeInasistencia(alumnoId, fechaEnZona(cuando, zonaEscolar())),
        estado: 'ENVIADO',
      },
      select: { id: true },
    });
    return aviso !== null;
  }

  /**
   * El niño ya tiene un paso ese día: el «no llegó» que siga en la cola, o que
   * falló y alguien podría reintentar, se descarta. Lo ENVIADO no se retira.
   */
  async descartarNoLlego(tenantId: string, alumnoId: string, cuando: Date): Promise<void> {
    await this.prisma.notificacion.updateMany({
      where: {
        tenantId,
        tipo: 'INASISTENCIA',
        claveUnica: claveDeInasistencia(alumnoId, fechaEnZona(cuando, zonaEscolar())),
        estado: { in: ['PENDIENTE', 'FALLIDO'] },
      },
      data: { estado: 'DESCARTADO', error: 'El alumno ya registró su paso ese día.' },
    });
  }

  /**
   * Cómo va la cola en este plantel. Es lo que necesita la dirección para
   * responder «¿se le avisó a esa familia?» sin abrir la base.
   */
  async resumenDeCola(tenantId: string, quien: UsuarioActual) {
    const recorte = await this.recorteDeCola(tenantId, quien);
    const porEstado = await this.prisma.notificacion.groupBy({
      by: ['estado', 'canal'],
      where: { tenantId, ...recorte },
      _count: { _all: true },
    });
    const problemas = await this.prisma.notificacion.findMany({
      where: { tenantId, estado: { in: ['FALLIDO', 'DESCARTADO'] }, ...recorte },
      orderBy: { creadoEn: 'desc' },
      take: 20,
      // Sin cuerpo: el resumen de la cola no necesita el texto del aviso.
      select: {
        id: true,
        tipo: true,
        canal: true,
        estado: true,
        intentos: true,
        error: true,
        creadoEn: true,
      },
    });
    return {
      conteos: porEstado.map((g) => ({
        estado: g.estado,
        canal: g.canal,
        total: g._count._all,
      })),
      ultimosProblemas: problemas,
    };
  }

  /**
   * La dirección de un nivel o carrera solo ve los avisos de sus alumnos: el que habla de uno, el que recibe él en su
   * cuenta o, si no habla de ninguno, el de una familia con un hijo suyo. `{}` para quien ve todo el plantel.
   */
  private async recorteDeCola(tenantId: string, quien: UsuarioActual): Promise<Prisma.NotificacionWhereInput> {
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    if (alcance.tipo === 'TODO') return {};
    const alumno = dondeAlumno(alcance);
    return {
      OR: [
        { alumno: { is: alumno } },
        { alumnoDestino: { is: alumno } },
        { alumnoId: null, tutor: { is: { relaciones: { some: { alumno: { is: alumno } } } } } },
      ],
    };
  }

  /**
   * Un FALLIDO vuelve a la cola. Si ya tiene `enviadaEn`, no se toca: reenviar
   * un aviso entregado es la forma más rápida de quemar la confianza del papá.
   */
  async reintentarFallido(tenantId: string, id: string, quien: UsuarioActual) {
    const aviso = await this.prisma.notificacion.findFirst({
      where: { id, tenantId, ...(await this.recorteDeCola(tenantId, quien)) },
      select: { id: true, estado: true, enviadaEn: true, intentos: true },
    });
    if (!aviso) throw new NotFoundException('Aviso no encontrado');
    if (aviso.enviadaEn) {
      throw new BadRequestException(
        'Ese aviso ya se entregó (tiene enviadaEn). No se reenvía.',
      );
    }
    if (aviso.estado !== 'FALLIDO') {
      throw new BadRequestException(
        `Solo se reintentan avisos FALLIDO (este está ${aviso.estado}).`,
      );
    }
    return this.prisma.notificacion.update({
      where: { id },
      data: {
        estado: 'PENDIENTE',
        intentos: 0,
        error: null,
        proximoIntentoEn: new Date(),
      },
      select: {
        id: true,
        tipo: true,
        canal: true,
        estado: true,
        intentos: true,
        proximoIntentoEn: true,
      },
    });
  }
}

/** Prisma marca la violación de índice único con P2002. */
function esChoqueDeUnico(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

export function tutoresDestino(relaciones: RelacionAviso[]): RelacionAviso['tutor'][] {
  const consentidores = relaciones.filter((r) => r.puedeConsentir);
  const lista = consentidores.length > 0 ? consentidores : relaciones;
  const vistos = new Set<string>();
  const out: RelacionAviso['tutor'][] = [];
  for (const r of lista) {
    if (vistos.has(r.tutor.id)) continue;
    vistos.add(r.tutor.id);
    out.push(r.tutor);
  }
  return out;
}
