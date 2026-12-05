import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { DocentesService } from './docentes.service';
import {
  calificarCuestionario,
  limpiarRespuesta,
  mezclar,
  paraContestar,
  validarPregunta,
  type Pregunta,
  type Respuesta,
  type TipoPregunta,
} from './dominio/cuestionario';
import { puedeEnviarIntento, ventanaDelAlumno, type CuentaIntento } from './dominio/intento';
import { EntregasService } from './entregas.service';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';

/** Segundos de gracia sobre el límite: lo que tarda en llegar el envío con mala señal. */
const GRACIA_MS = 30_000;
const esDuplicado = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';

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
    /** A-01 — avisa a la familia; opcional por la misma razón que en `LmsService`. */
    @Optional() private readonly avisosAcademicos?: AvisosAcademicosService,
  ) {}

  private async exigirDocente(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const tarea = await this.entregas.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException('El cuestionario lo arma quien da el curso o dirección.');
    }
    return tarea;
  }

  /** Alumnos que ya lo abrieron o lo enviaron (con un intento abierto el reloj ya corre). */
  private async intentosDe(tareaId: string) {
    return this.prisma.intentoCuestionario.count({ where: { tareaId } });
  }

  private async sinEnviosTodavia(tareaId: string) {
    if ((await this.intentosDe(tareaId)) > 0) {
      throw new ConflictException(
        'Ya hay alumnos que lo abrieron o lo contestaron: cambiar las preguntas haría injusta la calificación.',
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
    // Con alumnos dentro, solo se puede cambiar cuándo ven las respuestas:
    // el tiempo y el orden ya los vivieron los demás.
    const actual = await this.prisma.cuestionario.findUnique({ where: { tareaId } });
    if (
      actual &&
      (actual.minutos !== data.minutos || actual.mezclar !== data.mezclar) &&
      (await this.intentosDe(tareaId)) > 0
    ) {
      throw new ConflictException(
        'Ya hay alumnos que lo abrieron: solo puedes cambiar cuándo ven las respuestas.',
      );
    }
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
    if (abierto && !intento) {
      // Se le acabó el tiempo sin enviar: se cierra como entregado con lo que
      // haya. Si no, cerrar la pestaña regalaría un reloj nuevo e intentos.
      await this.registrarEnvio(abierto.id, quien.id, {}, abierto.limiteEn ?? ahora, true);
    }

    if (!intento) {
      const [enviados, devueltos, excepcion] = await Promise.all([
        this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId } }),
        this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId, estado: 'DEVUELTO' } }),
        this.prisma.excepcionTarea.findUnique({
          where: { tareaId_alumnoId: { tareaId, alumnoId } },
        }),
      ]);
      const v = puedeEnviarIntento(tarea, enviados, ahora, excepcion, devueltos);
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
      // El límite es lo que llegue antes: los minutos o el cierre del alumno
      // (el mismo que usa puedeEnviarIntento, con su prórroga corrida).
      const porMinutos = cuestionario.minutos
        ? ahora.getTime() + cuestionario.minutos * 60_000
        : null;
      const { cierra } = ventanaDelAlumno(tarea, excepcion);
      const limite = [porMinutos, cierra?.getTime() ?? null].filter((x): x is number => x !== null);
      try {
        intento = await this.prisma.intentoCuestionario.create({
          data: {
            tareaId,
            alumnoId,
            iniciadoEn: ahora,
            limiteEn: limite.length ? new Date(Math.min(...limite)) : null,
          },
        });
      } catch (e) {
        // Dos pestañas abriendo a la vez: el índice único deja uno solo abierto.
        if (!esDuplicado(e)) throw e;
        intento = await this.prisma.intentoCuestionario.findFirst({
          where: { tareaId, alumnoId, enviadoEn: null },
        });
        if (!intento) throw new ConflictException('Vuelve a intentarlo.');
      }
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
    respuestas: Record<string, unknown>,
    ahora = new Date(),
  ) {
    if (quien.rol !== 'ALUMNO' || !quien.alumnoId) {
      throw new ForbiddenException('El cuestionario lo contesta el alumno.');
    }
    const intento = await this.prisma.intentoCuestionario.findFirst({
      where: {
        id: intentoId,
        alumnoId: quien.alumnoId,
        alumno: { tenantId, activo: true },
        tarea: { curso: { tenantId } },
      },
      select: { id: true, enviadoEn: true, limiteEn: true },
    });
    if (!intento) throw new NotFoundException('Intento no encontrado');
    if (intento.enviadoEn) throw new ConflictException('Este intento ya se envió.');
    if (intento.limiteEn && ahora.getTime() > intento.limiteEn.getTime() + GRACIA_MS) {
      throw new ForbiddenException('Se acabó el tiempo para este intento.');
    }
    return this.registrarEnvio(intentoId, quien.id, respuestas, ahora, false);
  }

  /**
   * Cierra un intento y lo convierte en entrega calificada. Una sola vía para
   * el envío del alumno y para el cierre automático de uno que se quedó sin tiempo.
   */
  private async registrarEnvio(
    intentoId: string,
    actorId: string,
    respuestas: Record<string, unknown>,
    ahora: Date,
    automatico: boolean,
  ) {
    const intento = await this.prisma.intentoCuestionario.findUnique({
      where: { id: intentoId },
      include: {
        tarea: {
          include: {
            cuestionario: { include: { preguntas: true } },
            curso: { select: { tenantId: true } },
          },
        },
      },
    });
    if (!intento?.tarea.cuestionario) throw new NotFoundException('Intento no encontrado');
    const { tarea } = intento;
    const cuestionario = tarea.cuestionario!;

    const preguntas = cuestionario.preguntas.map((p) => this.aPregunta(p));
    const ids = new Set(preguntas.map((p) => p.id));
    const limpias: Record<string, Respuesta> = {};
    const entrada =
      respuestas && typeof respuestas === 'object' && !Array.isArray(respuestas) ? respuestas : {};
    for (const [k, v] of Object.entries(entrada)) {
      if (!ids.has(k)) continue;
      const r = limpiarRespuesta(v);
      if (r !== undefined) limpias[k] = r;
    }
    const r = calificarCuestionario(preguntas, limpias);

    const recibo = randomBytes(8)
      .toString('hex')
      .toUpperCase()
      .replace(/(.{4})(?=.)/g, '$1-');
    const { tareaId, alumnoId } = intento;
    const excepcion = await this.prisma.excepcionTarea.findUnique({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
    });
    const { vence } = ventanaDelAlumno(tarea, excepcion);
    const maximo =
      tarea.intentosMax === null
        ? null
        : tarea.intentosMax + Math.max(0, excepcion?.intentosExtra ?? 0);

    let resultado;
    try {
      resultado = await this.prisma.$transaction(async (tx) => {
        // Marcar enviado primero y solo si sigue abierto: dos envíos a la vez, uno gana.
        const tomado = await tx.intentoCuestionario.updateMany({
          where: { id: intentoId, enviadoEn: null },
          data: { enviadoEn: ahora, respuestas: limpias as never },
        });
        if (tomado.count !== 1) throw new ConflictException('Este intento ya se envió.');
        const previos = await tx.intentoEntrega.count({ where: { tareaId, alumnoId } });
        const devueltos = await tx.intentoEntrega.count({
          where: { tareaId, alumnoId, estado: 'DEVUELTO' },
        });
        // Se revisa otra vez aquí: entre abrir y enviar pudo entrar otro envío.
        // Los devueltos no gastan el límite (misma regla que puedeEnviarIntento).
        if (maximo !== null && previos - devueltos >= maximo) {
          throw new ForbiddenException('Ya usaste todos tus intentos.');
        }
        const entrega = await tx.intentoEntrega.create({
          data: {
            tareaId,
            alumnoId,
            numero: previos + 1,
            enviadoEn: ahora,
            tarde: Boolean(vence && ahora > vence),
            recibo,
            enviadoPorId: actorId,
            estado: 'CALIFICADO',
            calificacion: r.calificacion,
            calificadoEn: ahora,
            ...(automatico ? { observacion: 'Se cerró solo al acabarse el tiempo.' } : {}),
          },
        });
        await tx.intentoCuestionario.update({
          where: { id: intentoId },
          data: { intentoEntregaId: entrega.id },
        });
        await tx.entrega.upsert({
          where: { tareaId_alumnoId: { tareaId, alumnoId } },
          update: { enviadaEn: ahora, registradaPorId: actorId },
          create: { tareaId, alumnoId, enviadaEn: ahora, registradaPorId: actorId },
        });
        await this.entregas.recalcularResumen(
          tx as never,
          tareaId,
          alumnoId,
          tarea.cuentaIntento as CuentaIntento,
          null,
        );
        return entrega;
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Otro envío llegó al mismo tiempo; recarga.');
      throw e;
    }

    // A-01 — el cuestionario se califica solo y la nota ya es visible para la
    // familia: un aviso por tutor, con la misma llave por versión que el resto.
    await this.avisosAcademicos?.calificacionesPublicadas(tarea.curso.tenantId, tareaId, [alumnoId]);

    const verCorrectas = await this.puedeVerCorrectas(tarea, cuestionario.mostrarRespuestas, ahora);
    return {
      recibo: resultado.recibo,
      calificacion: r.calificacion,
      puntos: r.puntos,
      posibles: r.posibles,
      detalle: verCorrectas ? r.detalle : undefined,
    };
  }

  /**
   * AL_CERRAR: cuando ya nadie puede contestar, contando las prórrogas de
   * todos (si no, el primero en terminar le pasaría las respuestas a quien
   * todavía tiene plazo). Sin fecha de cierre nunca cierra: no se muestran.
   */
  async respuestasVisiblesDesde(tarea: {
    id: string;
    venceEn: Date | null;
    cierraEn: Date | null;
    aceptaTarde: boolean;
  }): Promise<Date | null> {
    const base = ventanaDelAlumno(tarea).cierra;
    if (!base) return null;
    const excepciones = await this.prisma.excepcionTarea.findMany({
      where: { tareaId: tarea.id },
      select: { venceEn: true },
    });
    let ultimo = base.getTime();
    for (const e of excepciones) {
      const c = ventanaDelAlumno(tarea, e).cierra;
      if (!c) return null;
      ultimo = Math.max(ultimo, c.getTime());
    }
    return new Date(ultimo + GRACIA_MS);
  }

  private async puedeVerCorrectas(
    tarea: { id: string; venceEn: Date | null; cierraEn: Date | null; aceptaTarde: boolean },
    cuando: string,
    ahora: Date,
  ) {
    if (cuando === 'AL_ENVIAR') return true;
    if (cuando === 'NUNCA') return false;
    const desde = await this.respuestasVisiblesDesde(tarea);
    return Boolean(desde && ahora >= desde);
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
      (await this.puedeVerCorrectas(
        intento.tarea,
        intento.tarea.cuestionario.mostrarRespuestas,
        ahora,
      ));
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
