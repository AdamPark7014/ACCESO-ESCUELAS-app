import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { DocentesService } from './docentes.service';
import {
  calificarCuestionario,
  mezclar,
  paraContestar,
  validarPregunta,
  type Pregunta,
  type Respuesta,
  type TipoPregunta,
} from './dominio/cuestionario';
import { puedeEnviarIntento, type CuentaIntento } from './dominio/intento';
import { EntregasService } from './entregas.service';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';

/** Segundos de gracia sobre el límite: lo que tarda en llegar el envío con mala señal. */
const GRACIA_MS = 30_000;
const TIPOS: TipoPregunta[] = ['OPCION_MULTIPLE', 'VERDADERO_FALSO', 'RESPUESTA_CORTA', 'NUMERICA'];

/**
 * Cuestionarios que se califican solos (P1 del informe de brechas).
 *
 * Un cuestionario cuelga de una tarea: usa sus fechas, sus intentos, sus
 * prórrogas y su categoría del libro. Cada envío crea un `IntentoEntrega`
 * ya calificado, así que boleta, libro y familia lo ven igual que cualquier
 * otra entrega.
 */
@Injectable()
export class CuestionariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly entregas: EntregasService,
  ) {}

  private async exigirDocente(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const tarea = await this.entregas.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException('El cuestionario lo arma quien da el curso o dirección.');
    }
    return tarea;
  }

  private async sinEnviosTodavia(tareaId: string) {
    const enviados = await this.prisma.intentoCuestionario.count({
      where: { tareaId, enviadoEn: { not: null } },
    });
    if (enviados > 0) {
      throw new ConflictException(
        'Ya hay alumnos que lo contestaron: cambiar las preguntas haría injusta la calificación.',
      );
    }
  }

  async configurar(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    dto: { minutos?: number | null; mezclar?: boolean; mostrarRespuestas?: string },
  ) {
    await this.exigirDocente(tenantId, tareaId, quien);
    const minutos =
      dto.minutos === undefined || dto.minutos === null ? null : Math.trunc(Number(dto.minutos));
    if (minutos !== null && !(minutos >= 1 && minutos <= 300)) {
      throw new BadRequestException('El tiempo va de 1 a 300 minutos, o sin límite.');
    }
    const mostrar = dto.mostrarRespuestas ?? 'AL_CERRAR';
    if (!['AL_ENVIAR', 'AL_CERRAR', 'NUNCA'].includes(mostrar)) {
      throw new BadRequestException('Cuándo mostrar respuestas: AL_ENVIAR, AL_CERRAR o NUNCA.');
    }
    const data = {
      minutos,
      mezclar: dto.mezclar !== false,
      mostrarRespuestas: mostrar as 'AL_ENVIAR' | 'AL_CERRAR' | 'NUNCA',
    };
    return this.prisma.cuestionario.upsert({
      where: { tareaId },
      update: data,
      create: { tareaId, ...data },
    });
  }

  async agregarPregunta(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    dto: {
      tipo?: string;
      enunciado?: string;
      puntos?: number;
      opciones?: Array<{ id: string; texto: string }>;
      correcta?: unknown;
      orden?: number;
    },
  ) {
    await this.exigirDocente(tenantId, tareaId, quien);
    const cuestionario = await this.prisma.cuestionario.findUnique({ where: { tareaId } });
    if (!cuestionario)
      throw new BadRequestException('Primero configura el cuestionario de la tarea.');
    await this.sinEnviosTodavia(tareaId);
    const tipo = String(dto.tipo ?? '') as TipoPregunta;
    if (!TIPOS.includes(tipo)) throw new BadRequestException('Tipo de pregunta desconocido.');
    const pregunta = {
      tipo,
      enunciado: sanearCuerpoNotificacion(String(dto.enunciado ?? ''))
        .trim()
        .slice(0, 2000),
      puntos: Number(dto.puntos ?? 1),
      opciones: Array.isArray(dto.opciones)
        ? dto.opciones.slice(0, 8).map((o, i) => ({
            id: String(o?.id ?? String.fromCharCode(97 + i)).slice(0, 20),
            texto: sanearCuerpoNotificacion(String(o?.texto ?? ''))
              .trim()
              .slice(0, 500),
          }))
        : undefined,
      correcta: dto.correcta,
    };
    const error = validarPregunta(pregunta);
    if (error) throw new BadRequestException(error);
    return this.prisma.preguntaCuestionario.create({
      data: {
        cuestionarioId: cuestionario.id,
        tipo: pregunta.tipo,
        enunciado: pregunta.enunciado,
        puntos: pregunta.puntos,
        opciones: (pregunta.opciones ?? undefined) as never,
        correcta: pregunta.correcta as never,
        orden: Number.isInteger(dto.orden) ? Number(dto.orden) : 0,
      },
    });
  }

  async borrarPregunta(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    preguntaId: string,
  ) {
    await this.exigirDocente(tenantId, tareaId, quien);
    await this.sinEnviosTodavia(tareaId);
    const r = await this.prisma.preguntaCuestionario.deleteMany({
      where: { id: preguntaId, cuestionario: { tareaId } },
    });
    if (r.count === 0) throw new NotFoundException('Pregunta no encontrada en este cuestionario.');
    return { borrada: true };
  }

  /** El docente ve el cuestionario completo, con respuestas correctas. */
  async verComoDocente(tenantId: string, quien: UsuarioActual, tareaId: string) {
    await this.exigirDocente(tenantId, tareaId, quien);
    return this.prisma.cuestionario.findUnique({
      where: { tareaId },
      include: { preguntas: { orderBy: [{ orden: 'asc' }, { id: 'asc' }] } },
    });
  }

  private aPregunta(p: {
    id: string;
    tipo: string;
    enunciado: string;
    puntos: number;
    opciones: unknown;
    correcta: unknown;
  }): Pregunta {
    return {
      id: p.id,
      tipo: p.tipo as TipoPregunta,
      enunciado: p.enunciado,
      puntos: p.puntos,
      opciones: (p.opciones as Pregunta['opciones']) ?? undefined,
      correcta: p.correcta,
    };
  }

  /**
   * Abre (o retoma) un intento y corre el reloj. Solo el alumno con su sesión:
   * un cuestionario no lo contesta la familia.
   */
  async iniciar(tenantId: string, quien: UsuarioActual, tareaId: string, ahora = new Date()) {
    if (quien.rol !== 'ALUMNO')
      throw new ForbiddenException('El cuestionario lo contesta el alumno.');
    const tarea = await this.entregas.tareaDelPlantel(tenantId, tareaId);
    const alumnoId = await this.entregas.alumnoQueEntrega(tenantId, quien, tarea.curso.grupoId);
    const cuestionario = await this.prisma.cuestionario.findUnique({
      where: { tareaId },
      include: { preguntas: { orderBy: [{ orden: 'asc' }, { id: 'asc' }] } },
    });
    if (!cuestionario || cuestionario.preguntas.length === 0) {
      throw new NotFoundException('Esta tarea no tiene cuestionario.');
    }

    const abierto = await this.prisma.intentoCuestionario.findFirst({
      where: { tareaId, alumnoId, enviadoEn: null },
      orderBy: { iniciadoEn: 'desc' },
    });
    let intento =
      abierto && (!abierto.limiteEn || abierto.limiteEn.getTime() + GRACIA_MS > ahora.getTime())
        ? abierto
        : null;

    if (!intento) {
      const [enviados, excepcion] = await Promise.all([
        this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId } }),
        this.prisma.excepcionTarea.findUnique({
          where: { tareaId_alumnoId: { tareaId, alumnoId } },
        }),
      ]);
      const v = puedeEnviarIntento(tarea, enviados, ahora, excepcion);
      if (!v.permitido) {
        throw new ForbiddenException({
          error: v.motivo,
          message:
            v.motivo === 'SIN_INTENTOS'
              ? 'Ya usaste todos tus intentos.'
              : v.motivo === 'AUN_NO_ABRE'
                ? 'El cuestionario todavía no abre.'
                : 'El cuestionario ya cerró.',
        });
      }
      // El límite es lo que llegue antes: los minutos o el cierre de la tarea.
      const porMinutos = cuestionario.minutos
        ? ahora.getTime() + cuestionario.minutos * 60_000
        : null;
      const cierre = tarea.aceptaTarde ? tarea.cierraEn : (excepcion?.venceEn ?? tarea.venceEn);
      const limite = [porMinutos, cierre?.getTime() ?? null].filter((x): x is number => x !== null);
      intento = await this.prisma.intentoCuestionario.create({
        data: {
          tareaId,
          alumnoId,
          iniciadoEn: ahora,
          limiteEn: limite.length ? new Date(Math.min(...limite)) : null,
        },
      });
    }

    const preguntas = cuestionario.preguntas.map((p) => this.aPregunta(p));
    const orden = cuestionario.mezclar
      ? mezclar(preguntas, `${alumnoId}:${intento.id}`)
      : preguntas;
    return {
      intentoId: intento.id,
      limiteEn: intento.limiteEn,
      preguntas: orden.map(paraContestar),
    };
  }

  async enviar(
    tenantId: string,
    quien: UsuarioActual,
    intentoId: string,
    respuestas: Record<string, Respuesta>,
    ahora = new Date(),
  ) {
    if (quien.rol !== 'ALUMNO' || !quien.alumnoId) {
      throw new ForbiddenException('El cuestionario lo contesta el alumno.');
    }
    const intento = await this.prisma.intentoCuestionario.findFirst({
      where: { id: intentoId, alumnoId: quien.alumnoId, tarea: { curso: { tenantId } } },
      include: {
        tarea: {
          include: {
            cuestionario: { include: { preguntas: true } },
          },
        },
      },
    });
    if (!intento || !intento.tarea.cuestionario)
      throw new NotFoundException('Intento no encontrado');
    if (intento.enviadoEn) throw new ConflictException('Este intento ya se envió.');
    if (intento.limiteEn && ahora.getTime() > intento.limiteEn.getTime() + GRACIA_MS) {
      throw new ForbiddenException('Se acabó el tiempo para este intento.');
    }

    const preguntas = intento.tarea.cuestionario.preguntas.map((p) => this.aPregunta(p));
    const ids = new Set(preguntas.map((p) => p.id));
    const limpias: Record<string, Respuesta> = {};
    for (const [k, v] of Object.entries(respuestas ?? {})) {
      if (!ids.has(k)) continue;
      limpias[k] =
        typeof v === 'string' ? v.slice(0, 500) : Array.isArray(v) ? v.slice(0, 8).map(String) : v;
    }
    const r = calificarCuestionario(preguntas, limpias);

    const recibo = randomBytes(8)
      .toString('hex')
      .toUpperCase()
      .replace(/(.{4})(?=.)/g, '$1-');
    const tareaId = intento.tareaId;
    const alumnoId = intento.alumnoId;

    const resultado = await this.prisma.$transaction(async (tx) => {
      // Marcar enviado primero y solo si sigue abierto: dos envíos a la vez, uno gana.
      const tomado = await tx.intentoCuestionario.updateMany({
        where: { id: intentoId, enviadoEn: null },
        data: { enviadoEn: ahora, respuestas: limpias as never },
      });
      if (tomado.count !== 1) throw new ConflictException('Este intento ya se envió.');
      const numero = (await tx.intentoEntrega.count({ where: { tareaId, alumnoId } })) + 1;
      const vence = intento.tarea.venceEn;
      const entrega = await tx.intentoEntrega.create({
        data: {
          tareaId,
          alumnoId,
          numero,
          enviadoEn: ahora,
          tarde: Boolean(vence && ahora > vence),
          recibo,
          enviadoPorId: quien.id,
          estado: 'CALIFICADO',
          calificacion: r.calificacion,
          calificadoEn: ahora,
        },
      });
      await tx.intentoCuestionario.update({
        where: { id: intentoId },
        data: { intentoEntregaId: entrega.id },
      });
      await tx.entrega.upsert({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
        update: { enviadaEn: ahora, registradaPorId: quien.id },
        create: { tareaId, alumnoId, enviadaEn: ahora, registradaPorId: quien.id },
      });
      await this.entregas.recalcularResumen(
        tx as never,
        tareaId,
        alumnoId,
        intento.tarea.cuentaIntento as CuentaIntento,
        null,
      );
      return entrega;
    });

    const verCorrectas = this.puedeVerCorrectas(
      intento.tarea,
      intento.tarea.cuestionario.mostrarRespuestas,
      ahora,
    );
    return {
      recibo: resultado.recibo,
      calificacion: r.calificacion,
      puntos: r.puntos,
      posibles: r.posibles,
      detalle: verCorrectas ? r.detalle : undefined,
    };
  }

  private puedeVerCorrectas(
    tarea: { venceEn: Date | null; cierraEn: Date | null; aceptaTarde: boolean },
    cuando: string,
    ahora: Date,
  ) {
    if (cuando === 'AL_ENVIAR') return true;
    if (cuando === 'NUNCA') return false;
    // AL_CERRAR: cuando ya nadie puede contestar (cierre, o vencimiento si no acepta tarde).
    const cierre = tarea.aceptaTarde ? tarea.cierraEn : tarea.venceEn;
    return Boolean(cierre && ahora > cierre);
  }

  /** Lo que contestó el alumno y, según la política, qué era lo correcto. */
  async resultado(tenantId: string, quien: UsuarioActual, intentoId: string, ahora = new Date()) {
    const intento = await this.prisma.intentoCuestionario.findFirst({
      where: { id: intentoId, tarea: { curso: { tenantId } } },
      include: {
        tarea: {
          include: {
            curso: { select: { id: true, grupoId: true } },
            cuestionario: {
              include: { preguntas: { orderBy: [{ orden: 'asc' }, { id: 'asc' }] } },
            },
          },
        },
      },
    });
    if (!intento || !intento.tarea.cuestionario)
      throw new NotFoundException('Intento no encontrado');
    let esDocente = false;
    if (quien.rol === 'ALUMNO' || quien.rol === 'TUTOR') {
      await this.entregas.alumnoQueEntrega(
        tenantId,
        quien,
        intento.tarea.curso.grupoId,
        intento.alumnoId,
      );
    } else if (await this.docentes.puedeConCurso(tenantId, intento.tarea.curso.id, quien)) {
      esDocente = true;
    } else {
      throw new ForbiddenException('Solo lo ve el alumno, su familia o quien da el curso.');
    }
    if (!intento.enviadoEn) throw new BadRequestException('Este intento todavía no se envía.');
    const preguntas = intento.tarea.cuestionario.preguntas.map((p) => this.aPregunta(p));
    const respuestas = (intento.respuestas ?? {}) as Record<string, Respuesta>;
    const r = calificarCuestionario(preguntas, respuestas);
    const verCorrectas =
      esDocente ||
      this.puedeVerCorrectas(intento.tarea, intento.tarea.cuestionario.mostrarRespuestas, ahora);
    return {
      calificacion: r.calificacion,
      puntos: r.puntos,
      posibles: r.posibles,
      preguntas: preguntas.map((p) => ({
        ...paraContestar(p),
        respuesta: respuestas[p.id] ?? null,
        ...(verCorrectas
          ? {
              correcta: p.correcta,
              acerto: r.detalle.find((d) => d.preguntaId === p.id)?.correcta ?? false,
            }
          : {}),
      })),
    };
  }
}
