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
  faltantesDelSorteo,
  limpiarRespuesta,
  mezclar,
  paraContestar,
  sortearPreguntas,
  TIPOS_PREGUNTA,
  validarPregunta,
  type Dificultad,
  type Pregunta,
  type PreguntaDeBanco,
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

const TIPOS: TipoPregunta[] = TIPOS_PREGUNTA;
const NIVELES = ['ABIERTO', 'VIGILADO', 'BLOQUEADO', 'BLOQUEADO_SALON'] as const;
const AL_SALIR = ['PAUSAR', 'ANOTAR', 'ENTREGAR'] as const;
type Nivel = (typeof NIVELES)[number];
type AlSalir = (typeof AL_SALIR)[number];

/** Lo que el maestro decide sobre la seguridad del examen. */
export interface AjustesExamen {
  minutos?: number | null;
  mezclar?: boolean;
  mostrarRespuestas?: string;
  nivel?: string;
  alSalir?: string;
  anularSiIA?: boolean;
  unaPorPantalla?: boolean;
  sinRegresar?: boolean;
  calculadora?: boolean;
}

/** Incidentes que puede reportar el cliente. Lo demás se rechaza. */
export const TIPOS_INCIDENTE = [
  'SALIO_PANTALLA_COMPLETA',
  'CAMBIO_PESTANA',
  'PERDIO_FOCO',
  'PEGAR',
  'CAPTURA',
  'SALIO_FIJADO',
  'ABRIO_APP_PROHIBIDA',
  'SIN_CONEXION',
  'REINICIO',
] as const;
/** Estos cuentan como «salió del examen»; los demás solo se anotan. */
const SALIDAS = new Set(['SALIO_PANTALLA_COMPLETA', 'CAMBIO_PESTANA', 'SALIO_FIJADO', 'ABRIO_APP_PROHIBIDA']);

/** Lo que manda el maestro para una pregunta, saneado y validado. Lo usan el cuestionario y el banco. */
export interface PreguntaEntrada {
  tipo?: string;
  enunciado?: string;
  puntos?: number;
  opciones?: Array<{ id: string; texto: string; lado?: string }>;
  correcta?: unknown;
}

export function preguntaDeEntrada(dto: PreguntaEntrada): Omit<Pregunta, 'id'> {
  const tipo = String(dto?.tipo ?? '') as TipoPregunta;
  if (!TIPOS.includes(tipo)) throw new BadRequestException('Tipo de pregunta desconocido.');
  const pregunta = {
    tipo,
    enunciado: sanearCuerpoNotificacion(String(dto.enunciado ?? ''))
      .trim()
      .slice(0, 2000),
    puntos: Number(dto.puntos ?? 1),
    opciones: Array.isArray(dto.opciones)
      ? dto.opciones.slice(0, 22).map((o, i) => ({
          id: String(o?.id ?? String.fromCharCode(97 + i)).slice(0, 20),
          texto: sanearCuerpoNotificacion(String(o?.texto ?? ''))
            .trim()
            .slice(0, 500),
          ...(o?.lado === 'izq' || o?.lado === 'der' ? { lado: o.lado as 'izq' | 'der' } : {}),
        }))
      : undefined,
    correcta: dto.correcta,
  };
  const error = validarPregunta(pregunta);
  if (error) throw new BadRequestException(error);
  return pregunta;
}

/** Las preguntas del banco llevan prefijo para no chocar con las fijas del cuestionario. */
const ID_BANCO = (id: string) => `b_${id}`;

/**
 * Pregunta de banco a pregunta de examen. El id que ve el alumno es el del
 * banco con prefijo: así su respuesta se califica contra la copia congelada.
 */
function deBanco(p: {
  id: string;
  tipo: string;
  enunciado: string;
  puntos: number;
  opciones: unknown;
  correcta: unknown;
  dificultad: string;
  tema: string | null;
}): PreguntaDeBanco {
  return {
    id: ID_BANCO(p.id),
    tipo: p.tipo as TipoPregunta,
    enunciado: p.enunciado,
    puntos: p.puntos,
    opciones: (p.opciones as Pregunta['opciones']) ?? undefined,
    correcta: p.correcta,
    dificultad: p.dificultad as Dificultad,
    tema: p.tema,
  };
}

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

  async configurar(tenantId: string, quien: UsuarioActual, tareaId: string, dto: AjustesExamen) {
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
    const actual = await this.prisma.cuestionario.findUnique({ where: { tareaId } });
    const nivel = (dto.nivel ?? actual?.nivel ?? 'ABIERTO') as Nivel;
    if (!NIVELES.includes(nivel)) {
      throw new BadRequestException('Nivel: ABIERTO, VIGILADO, BLOQUEADO o BLOQUEADO_SALON.');
    }
    // Fase 1: el bloqueo de verdad vive en la app y todavía no sale. Ofrecerlo
    // sin la app sería prometer un candado que no existe.
    if (nivel === 'BLOQUEADO' || nivel === 'BLOQUEADO_SALON') {
      throw new BadRequestException('El nivel Bloqueado llega con el modo examen de la app.');
    }
    const alSalir = (dto.alSalir ?? actual?.alSalir ?? 'PAUSAR') as AlSalir;
    if (!AL_SALIR.includes(alSalir)) {
      throw new BadRequestException('Al salir: PAUSAR, ANOTAR o ENTREGAR.');
    }
    const unaPorPantalla = dto.unaPorPantalla ?? actual?.unaPorPantalla ?? false;
    const data = {
      minutos,
      mezclar: dto.mezclar !== false,
      mostrarRespuestas: mostrar as 'AL_ENVIAR' | 'AL_CERRAR' | 'NUNCA',
      nivel,
      alSalir,
      anularSiIA: dto.anularSiIA ?? actual?.anularSiIA ?? true,
      unaPorPantalla,
      // «No regresar» solo tiene sentido viendo una pregunta a la vez.
      sinRegresar: unaPorPantalla ? (dto.sinRegresar ?? actual?.sinRegresar ?? false) : false,
      calculadora: dto.calculadora ?? actual?.calculadora ?? false,
    };
    // Con alumnos dentro, solo se puede cambiar cuándo ven las respuestas:
    // el tiempo, el orden y las reglas de seguridad ya los vivieron los demás.
    if (
      actual &&
      (actual.minutos !== data.minutos ||
        actual.mezclar !== data.mezclar ||
        (actual.nivel !== undefined && actual.nivel !== data.nivel) ||
        (actual.alSalir !== undefined && actual.alSalir !== data.alSalir) ||
        (actual.unaPorPantalla !== undefined && actual.unaPorPantalla !== data.unaPorPantalla) ||
        (actual.sinRegresar !== undefined && actual.sinRegresar !== data.sinRegresar)) &&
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
      opciones?: Array<{ id: string; texto: string; lado?: string }>;
      correcta?: unknown;
      orden?: number;
    },
  ) {
    await this.exigirDocente(tenantId, tareaId, quien);
    const cuestionario = await this.prisma.cuestionario.findUnique({ where: { tareaId } });
    if (!cuestionario)
      throw new BadRequestException('Primero configura el cuestionario de la tarea.');
    await this.sinEnviosTodavia(tareaId);
    const pregunta = preguntaDeEntrada(dto);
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
      include: {
        preguntas: { orderBy: [{ orden: 'asc' }, { id: 'asc' }] },
        sorteos: {
          orderBy: { orden: 'asc' },
          include: { banco: { select: { id: true, nombre: true } } },
        },
      },
    });
  }

  /** Preguntas de los bancos que usan las reglas, por banco. */
  private async preguntasDeBancos(bancoIds: string[]): Promise<Record<string, PreguntaDeBanco[]>> {
    if (bancoIds.length === 0) return {};
    const filas = await this.prisma.preguntaBanco.findMany({
      where: { bancoId: { in: [...new Set(bancoIds)] } },
      orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
    });
    const r: Record<string, PreguntaDeBanco[]> = {};
    for (const f of filas) (r[f.bancoId] ??= []).push(deBanco(f));
    return r;
  }

  /**
   * «A cada alumno le tocan N de este banco». Reemplaza las reglas del
   * cuestionario. Revisa que los bancos sean del plantel y alcancen.
   */
  async definirSorteo(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    reglas: Array<{ bancoId?: string; cantidad?: number; dificultad?: string | null; tema?: string | null }>,
  ) {
    await this.exigirDocente(tenantId, tareaId, quien);
    const cuestionario = await this.prisma.cuestionario.findUnique({ where: { tareaId } });
    if (!cuestionario) throw new BadRequestException('Primero configura el cuestionario de la tarea.');
    await this.sinEnviosTodavia(tareaId);
    if (!Array.isArray(reglas) || reglas.length > 10) {
      throw new BadRequestException('De 0 a 10 reglas de sorteo.');
    }
    const limpias = reglas.map((r, i) => {
      const cantidad = Math.trunc(Number(r?.cantidad));
      if (!(cantidad >= 1 && cantidad <= 100)) {
        throw new BadRequestException('Cada regla saca de 1 a 100 preguntas.');
      }
      const dificultad = r?.dificultad ?? null;
      if (dificultad !== null && !['FACIL', 'MEDIA', 'DIFICIL'].includes(dificultad)) {
        throw new BadRequestException('Dificultad: FACIL, MEDIA o DIFICIL.');
      }
      return {
        bancoId: String(r?.bancoId ?? ''),
        cantidad,
        dificultad: dificultad as Dificultad | null,
        tema: r?.tema ? String(r.tema).trim().slice(0, 80) || null : null,
        orden: i,
      };
    });
    const bancoIds = [...new Set(limpias.map((r) => r.bancoId))];
    const visibles = await this.prisma.bancoPreguntas.findMany({
      where: {
        id: { in: bancoIds },
        tenantId,
        OR: [{ autorUsuarioId: quien.id }, { compartido: true }],
      },
      select: { id: true },
    });
    if (visibles.length !== bancoIds.length) {
      throw new ForbiddenException('Solo puedes sortear de tus bancos o de los compartidos del plantel.');
    }
    const faltan = faltantesDelSorteo(limpias, await this.preguntasDeBancos(bancoIds));
    if (faltan.length > 0) {
      const f = faltan[0];
      throw new BadRequestException(
        `La regla ${f.indice + 1} pide más preguntas de las que tiene el banco: faltan ${f.faltan}.`,
      );
    }
    await this.prisma.$transaction([
      this.prisma.reglaSorteo.deleteMany({ where: { cuestionarioId: cuestionario.id } }),
      ...limpias.map((r) =>
        this.prisma.reglaSorteo.create({ data: { cuestionarioId: cuestionario.id, ...r } }),
      ),
    ]);
    return this.verComoDocente(tenantId, quien, tareaId);
  }

  /** Preguntas congeladas de un intento sorteado (o ninguna). */
  private congeladas(json: unknown): Pregunta[] {
    return Array.isArray(json) ? (json as Pregunta[]) : [];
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
    const alumnoId = await this.entregas.alumnoQueEntrega(tenantId, quien, tarea.curso.id);
    const cuestionario = await this.prisma.cuestionario.findUnique({
      where: { tareaId },
      include: {
        preguntas: { orderBy: [{ orden: 'asc' }, { id: 'asc' }] },
        sorteos: { orderBy: { orden: 'asc' } },
      },
    });
    const reglas = cuestionario?.sorteos ?? [];
    if (!cuestionario || (cuestionario.preguntas.length === 0 && reglas.length === 0)) {
      throw new NotFoundException('Esta tarea no tiene cuestionario.');
    }
    if (cuestionario.nivel === 'BLOQUEADO' || cuestionario.nivel === 'BLOQUEADO_SALON') {
      throw new ForbiddenException({
        error: 'SOLO_EN_LA_APP',
        message: 'Este examen se contesta en la app de QuillSlate.',
      });
    }

    const abierto = await this.prisma.intentoCuestionario.findFirst({
      where: { tareaId, alumnoId, enviadoEn: null },
      orderBy: { iniciadoEn: 'desc' },
    });
    let intento =
      abierto && (!abierto.limiteEn || abierto.limiteEn.getTime() + GRACIA_MS > ahora.getTime())
        ? abierto
        : null;
    if (intento?.anuladoEn) {
      throw new ForbiddenException({
        error: 'ANULADO',
        message: 'Tu examen quedó anulado. Tu maestro decide si lo reabre.',
      });
    }
    if (intento?.pausadoEn) {
      throw new ForbiddenException({
        error: 'PAUSADO',
        message: 'Tu examen está en pausa. Pide a tu maestro que lo reanude.',
      });
    }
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
        // Con sorteo, sus preguntas del banco se congelan aquí: editar el banco
        // después no cambia lo que contestó ni cómo se califica.
        let sorteadas: PreguntaDeBanco[] | null = null;
        if (reglas.length > 0) {
          const bancos = await this.preguntasDeBancos(reglas.map((r) => r.bancoId));
          const rs = reglas.map((r) => ({
            bancoId: r.bancoId,
            cantidad: r.cantidad,
            dificultad: r.dificultad as Dificultad | null,
            tema: r.tema,
          }));
          if (faltantesDelSorteo(rs, bancos).length > 0) {
            throw new ConflictException(
              'El banco de preguntas ya no alcanza para este examen. Avísale a tu maestro.',
            );
          }
          sorteadas = sortearPreguntas(rs, bancos, `${alumnoId}:${tareaId}:${enviados}`);
        }
        intento = await this.prisma.intentoCuestionario.create({
          data: {
            tareaId,
            alumnoId,
            iniciadoEn: ahora,
            limiteEn: limite.length ? new Date(Math.min(...limite)) : null,
            ...(sorteadas ? { preguntasSorteadas: sorteadas as never } : {}),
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

    const preguntas = [
      ...cuestionario.preguntas.map((p) => this.aPregunta(p)),
      ...this.congeladas((intento as { preguntasSorteadas?: unknown }).preguntasSorteadas),
    ];
    const orden = cuestionario.mezclar
      ? mezclar(preguntas, `${alumnoId}:${intento.id}`)
      : preguntas;
    return {
      intentoId: intento.id,
      limiteEn: intento.limiteEn,
      examen: {
        nivel: cuestionario.nivel ?? 'ABIERTO',
        alSalir: cuestionario.alSalir ?? 'PAUSAR',
        unaPorPantalla: cuestionario.unaPorPantalla ?? false,
        sinRegresar: cuestionario.sinRegresar ?? false,
        calculadora: cuestionario.calculadora ?? false,
      },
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
      select: { id: true, enviadoEn: true, limiteEn: true, pausadoEn: true, anuladoEn: true },
    });
    if (!intento) throw new NotFoundException('Intento no encontrado');
    if (intento.enviadoEn) throw new ConflictException('Este intento ya se envió.');
    if (intento.anuladoEn) {
      throw new ForbiddenException({ error: 'ANULADO', message: 'Tu examen quedó anulado.' });
    }
    if (intento.pausadoEn) {
      throw new ForbiddenException({
        error: 'PAUSADO',
        message: 'Tu examen está en pausa. Pide a tu maestro que lo reanude.',
      });
    }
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

    const preguntas = [
      ...cuestionario.preguntas.map((p) => this.aPregunta(p)),
      ...this.congeladas(intento.preguntasSorteadas),
    ];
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
        intento.tarea.curso.id,
        intento.alumnoId,
      );
    } else if (await this.docentes.puedeConCurso(tenantId, intento.tarea.curso.id, quien)) {
      esDocente = true;
    } else {
      throw new ForbiddenException('Solo lo ve el alumno, su familia o quien da el curso.');
    }
    if (!intento.enviadoEn) throw new BadRequestException('Este intento todavía no se envía.');
    const preguntas = [
      ...intento.tarea.cuestionario.preguntas.map((p) => this.aPregunta(p)),
      ...this.congeladas(intento.preguntasSorteadas),
    ];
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

  /* ───────────────────────── Vigilancia del examen ───────────────────────── */

  /**
   * El cliente avisa lo que pasó (salió de pantalla completa, cambió de
   * pestaña, abrió una IA…). El servidor decide qué sigue según el examen:
   * anular, pausar, entregar o solo anotar. Responde la acción para que el
   * cliente la muestre.
   */
  async reportarIncidente(
    tenantId: string,
    quien: UsuarioActual,
    intentoId: string,
    dto: { tipo?: string; segundos?: number; detalle?: string; ocurrioEn?: string },
    ahora = new Date(),
  ): Promise<{ accion: 'ANOTADO' | 'PAUSADO' | 'ENTREGAR' | 'ANULADO' }> {
    if (quien.rol !== 'ALUMNO' || !quien.alumnoId) {
      throw new ForbiddenException('Solo el alumno reporta lo que pasa en su examen.');
    }
    const tipo = String(dto?.tipo ?? '');
    if (!(TIPOS_INCIDENTE as readonly string[]).includes(tipo)) {
      throw new BadRequestException('Tipo de incidente desconocido.');
    }
    const intento = await this.prisma.intentoCuestionario.findFirst({
      where: {
        id: intentoId,
        alumnoId: quien.alumnoId,
        alumno: { tenantId, activo: true },
        tarea: { curso: { tenantId } },
      },
      include: { tarea: { include: { cuestionario: true } } },
    });
    if (!intento?.tarea.cuestionario) throw new NotFoundException('Intento no encontrado');
    if (intento.enviadoEn) return { accion: 'ANOTADO' };
    const c = intento.tarea.cuestionario;
    // La hora del cliente solo se acepta si es razonable: ni futura ni de antes de abrir.
    const dicha = dto?.ocurrioEn ? new Date(dto.ocurrioEn) : ahora;
    const ocurrioEn =
      Number.isFinite(dicha.getTime()) && dicha <= ahora && dicha >= intento.iniciadoEn ? dicha : ahora;
    const segundos = Number.isFinite(Number(dto?.segundos))
      ? Math.max(0, Math.min(86_400, Math.trunc(Number(dto.segundos))))
      : null;
    const detalle = dto?.detalle ? String(dto.detalle).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 60) : null;
    await this.prisma.incidenteExamen.create({
      data: { intentoId, tipo, ocurrioEn, segundos, detalle },
    });

    if (c.nivel === 'ABIERTO' || !SALIDAS.has(tipo)) return { accion: 'ANOTADO' };
    if (tipo === 'ABRIO_APP_PROHIBIDA' && c.anularSiIA) {
      await this.prisma.intentoCuestionario.updateMany({
        where: { id: intentoId, enviadoEn: null },
        data: { anuladoEn: ahora, motivoAnulado: detalle ? `Abrió ${detalle}` : 'Abrió una app prohibida' },
      });
      return { accion: 'ANULADO' };
    }
    if (c.alSalir === 'PAUSAR') {
      await this.prisma.intentoCuestionario.updateMany({
        where: { id: intentoId, enviadoEn: null, pausadoEn: null },
        data: { pausadoEn: ahora },
      });
      return { accion: 'PAUSADO' };
    }
    return { accion: c.alSalir === 'ENTREGAR' ? 'ENTREGAR' : 'ANOTADO' };
  }

  private async intentoDelDocente(tenantId: string, quien: UsuarioActual, intentoId: string) {
    const intento = await this.prisma.intentoCuestionario.findFirst({
      where: { id: intentoId, tarea: { curso: { tenantId } } },
      include: { tarea: { select: { id: true, curso: { select: { id: true } } } } },
    });
    if (!intento) throw new NotFoundException('Intento no encontrado');
    if (!(await this.docentes.puedeConCurso(tenantId, intento.tarea.curso.id, quien))) {
      throw new ForbiddenException('Solo quien da el curso o dirección.');
    }
    return intento;
  }

  /**
   * El maestro deja seguir a un alumno pausado o anulado. Queda anotado
   * quién y cuándo. El reloj no se regresa: el tiempo fuera también contó.
   */
  async dejarContinuar(tenantId: string, quien: UsuarioActual, intentoId: string, ahora = new Date()) {
    const intento = await this.intentoDelDocente(tenantId, quien, intentoId);
    if (intento.enviadoEn) throw new ConflictException('Este intento ya se envió.');
    await this.prisma.$transaction([
      this.prisma.intentoCuestionario.update({
        where: { id: intentoId },
        data: { pausadoEn: null, anuladoEn: null, motivoAnulado: null },
      }),
      this.prisma.incidenteExamen.create({
        data: { intentoId, tipo: 'CODIGO_DOCENTE', ocurrioEn: ahora, detalle: 'Dejó continuar' },
      }),
    ]);
    return { continua: true };
  }

  /** El maestro anula un intento a mano (lo vio copiando, por ejemplo). */
  async anular(tenantId: string, quien: UsuarioActual, intentoId: string, motivo?: string, ahora = new Date()) {
    const intento = await this.intentoDelDocente(tenantId, quien, intentoId);
    if (intento.enviadoEn) throw new ConflictException('Este intento ya se envió.');
    const texto = sanearCuerpoNotificacion(String(motivo ?? '')).trim().slice(0, 200) || 'Anulado por el maestro';
    await this.prisma.intentoCuestionario.update({
      where: { id: intentoId },
      data: { anuladoEn: ahora, motivoAnulado: texto },
    });
    return { anulado: true };
  }

  /**
   * Tablero del maestro: quién está contestando, quién está en pausa o
   * anulado, quién ya entregó y qué incidentes tuvo cada uno.
   */
  async enVivo(tenantId: string, quien: UsuarioActual, tareaId: string) {
    await this.exigirDocente(tenantId, tareaId, quien);
    const intentos = await this.prisma.intentoCuestionario.findMany({
      where: { tareaId },
      orderBy: { iniciadoEn: 'desc' },
      take: 500,
      select: {
        id: true,
        iniciadoEn: true,
        limiteEn: true,
        enviadoEn: true,
        pausadoEn: true,
        anuladoEn: true,
        motivoAnulado: true,
        alumno: { select: { id: true, persona: { select: { nombre: true } } } },
        incidentes: {
          orderBy: { ocurrioEn: 'asc' },
          select: { tipo: true, ocurrioEn: true, segundos: true, detalle: true },
        },
      },
    });
    return intentos.map((i) => ({
      intentoId: i.id,
      alumno: { id: i.alumno.id, nombre: i.alumno.persona.nombre },
      iniciadoEn: i.iniciadoEn,
      limiteEn: i.limiteEn,
      enviadoEn: i.enviadoEn,
      estado: i.enviadoEn ? 'ENTREGO' : i.anuladoEn ? 'ANULADO' : i.pausadoEn ? 'PAUSADO' : 'CONTESTANDO',
      motivoAnulado: i.motivoAnulado,
      incidentes: i.incidentes,
    }));
  }
}
