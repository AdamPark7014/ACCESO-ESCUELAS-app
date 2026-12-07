import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenArchivosService } from './archivos/almacen';
import { DocentesService } from './docentes.service';
import {
  MAX_TEXTO,
  REGLA_IA,
  esNivelIA,
  fragmentosPegados,
  idsParaAdelgazar,
  limpiarPreguntas,
  preguntasDesdeTexto,
  resumirRedaccion,
  tutorDisponible,
  type NivelIA,
} from './dominio/autoria';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import { inscritosEn } from './inscripcion-seccion';

/**
 * Tanda 3 (07-12-2026) — autoría honesta: historial de redacción, nivel de IA por tarea, defensa oral corta y
 * tutor socrático. Nada aquí da un «% hecho con IA» (ver `dominio/autoria.ts`).
 *
 * IA: siempre por la puerta única (`ANTHROPIC_BASE_URL` + token del proyecto en `ANTHROPIC_API_KEY`, guía
 * `C:\dev\scripts\ai-os\IA-CLAUDE.md`), con Haiku 5.5 y esfuerzo bajo. Sin esas variables:
 * - la defensa oral sale igual, con preguntas sacadas del texto por código (`origen: 'TEXTO'`);
 * - el tutor dice que no está disponible (503) y la tarea se hace sin él.
 * Nunca se manda el nombre del alumno a la IA, ni se guarda en bitácora el texto enviado o recibido.
 */

const MODELO = 'claude-haiku-5-5';
const MAX_AUDIO = 5 * 1024 * 1024;
const MAX_MENSAJES_TUTOR = 60;
const MAX_MENSAJE_ALUMNO = 1_200;

type MensajeTutor = { rol: 'alumno' | 'tutor'; texto: string; en: string };

const SISTEMA_DEFENSA = `Eres asistente de un maestro de una escuela en México. Recibes la entrega escrita de un alumno.
Propón exactamente 3 preguntas cortas para una defensa oral de 2 minutos que solo pueda contestar bien quien
escribió ese texto: sobre afirmaciones, ejemplos o razonamientos concretos que aparecen en él.
Reglas: español de México, tuteo, una idea por pregunta, máximo 30 palabras cada una, sin evaluar ni acusar,
sin mencionar inteligencia artificial, sin pedir datos personales. Si el texto es muy corto, pregunta por su
contenido general y por cómo lo hizo.`;

const SISTEMA_TUTOR = `Eres un tutor socrático dentro de una tarea escolar en México. Hablas con un alumno en español de
México, con tuteo, frases cortas y tono amable.
Tu trabajo es que el alumno piense, no darle la respuesta: haz una pregunta a la vez, pide que explique su idea,
sugiere por dónde buscar y señala lo que está bien. Nunca escribas el trabajo por él ni des la solución completa,
aunque la pida o diga que el maestro lo permite; en ese caso explica que tu papel es ayudarle a llegar solo.
Respeta la regla de IA de la tarea que viene en el mensaje: con «Ideas» ayudas a generar ideas o un esquema;
con «Edición» comentas cómo mejorar lo que ya escribió, sin reescribirlo; con «Libre» puedes explicar más, pero
sigue guiando. No pidas ni repitas datos personales. Si el alumno habla de algo que lo pone en riesgo (violencia,
autolesión, acoso), dile con calma que lo platique hoy con su maestro, orientación o un adulto de confianza.
Responde en 120 palabras o menos.`;

@Injectable()
export class AutoriaService {
  private readonly logger = new Logger(AutoriaService.name);
  private cliente: Anthropic | null | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly almacen: AlmacenArchivosService,
  ) {}

  /* ── IA por la puerta única ─────────────────────────────────────────────── */

  iaConfigurada(): boolean {
    return !!process.env.ANTHROPIC_BASE_URL && !!process.env.ANTHROPIC_API_KEY;
  }

  private ia(): Anthropic | null {
    if (this.cliente !== undefined) return this.cliente;
    this.cliente = this.iaConfigurada() ? new Anthropic({ timeout: 20_000, maxRetries: 1 }) : null;
    return this.cliente;
  }

  /* ── Permisos ───────────────────────────────────────────────────────────── */

  private async tarea(tenantId: string, tareaId: string) {
    const t = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: {
        id: true,
        titulo: true,
        descripcion: true,
        nivelIA: true,
        abreEn: true,
        cursoId: true,
        curso: { select: { grupoId: true, nombre: true } },
        unidadId: true,
        unidad: { select: { publicaEn: true } },
      },
    });
    if (!t) throw new NotFoundException('Tarea no encontrada');
    return t;
  }

  /** El alumno con su cuenta, sobre una tarea de su grupo que ya puede ver. */
  private async alumnoDeLaTarea(tenantId: string, tareaId: string, quien: UsuarioActual) {
    if (quien.rol !== 'ALUMNO' || !quien.alumnoId) {
      throw new ForbiddenException('Esto lo usa el alumno con su propia cuenta.');
    }
    const t = await this.tarea(tenantId, tareaId);
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: quien.alumnoId, tenantId, activo: true, ...inscritosEn(t.cursoId) },
      select: { id: true },
    });
    if (!alumno) throw new ForbiddenException('Esa tarea no es de tu grupo.');
    const ahora = Date.now();
    const cerrada =
      (t.abreEn && t.abreEn.getTime() > ahora) ||
      (t.unidadId && !(t.unidad?.publicaEn && t.unidad.publicaEn.getTime() <= ahora));
    if (cerrada) throw new ForbiddenException('Esa tarea todavía no está disponible.');
    return { tarea: t, alumnoId: alumno.id };
  }

  /** Quien da el curso hoy o dirección (el mismo candado que calificar). */
  private async maestroDeLaTarea(tenantId: string, tareaId: string, quien: UsuarioActual, alumnoId?: string) {
    const t = await this.tarea(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, t.cursoId, quien))) {
      throw new ForbiddenException('Solo lo ve quien da el curso o dirección.');
    }
    if (alumnoId) {
      const a = await this.prisma.alumno.findFirst({
        where: { id: alumnoId, tenantId, ...inscritosEn(t.cursoId) },
        select: { id: true },
      });
      if (!a) throw new NotFoundException('Ese alumno no es del grupo de la tarea.');
    }
    return t;
  }

  /* ── Regla de IA de la tarea ────────────────────────────────────────────── */

  async fijarNivel(tenantId: string, tareaId: string, quien: UsuarioActual, nivel: unknown) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien);
    if (nivel !== null && !esNivelIA(nivel)) throw new BadRequestException('Regla de IA inválida.');
    const t = await this.prisma.tarea.update({
      where: { id: tareaId },
      data: { nivelIA: (nivel as NivelIA | null) ?? null },
      select: { id: true, nivelIA: true },
    });
    return { ...t, regla: t.nivelIA ? REGLA_IA[t.nivelIA] : null };
  }

  /* ── Lado del alumno: escribir con historial ────────────────────────────── */

  async miRedaccion(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const { tarea, alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const r = await this.prisma.redaccionEntrega.findUnique({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      select: { texto: true, declaracionIA: true, actualizadoEn: true },
    });
    return {
      texto: r?.texto ?? '',
      declaracionIA: r?.declaracionIA ?? null,
      guardadoEn: r?.actualizadoEn?.toISOString() ?? null,
      nivelIA: tarea.nivelIA,
      regla: tarea.nivelIA ? REGLA_IA[tarea.nivelIA] : null,
      tutor: tutorDisponible(tarea.nivelIA) && this.iaConfigurada(),
    };
  }

  /** Guarda una foto del texto. La web la manda cada ~20 s mientras se escribe y al pegar un bloque. */
  async guardarInstantanea(
    tenantId: string,
    tareaId: string,
    quien: UsuarioActual,
    dto: { texto?: string; tecleados?: number; pegados?: number; pegado?: string | null },
    ahora = new Date(),
  ) {
    const { alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const texto = String(dto.texto ?? '').slice(0, MAX_TEXTO);
    const entero = (v: unknown) => Math.max(0, Math.min(MAX_TEXTO, Math.trunc(Number(v) || 0)));
    const pegado = dto.pegado ? String(dto.pegado).slice(0, 4_000) : null;
    const redaccion = await this.prisma.redaccionEntrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { texto },
      create: { tenantId, tareaId, alumnoId, texto },
      select: { id: true },
    });
    await this.prisma.instantaneaRedaccion.create({
      data: {
        redaccionId: redaccion.id,
        en: ahora,
        texto,
        tecleados: entero(dto.tecleados),
        pegados: entero(dto.pegados),
        pegado,
      },
    });
    // Tope de fotos: se adelgazan las viejas (nunca las de pegado, la primera ni la última).
    const total = await this.prisma.instantaneaRedaccion.count({ where: { redaccionId: redaccion.id } });
    if (total > 320) {
      const fotos = await this.prisma.instantaneaRedaccion.findMany({
        where: { redaccionId: redaccion.id },
        select: { id: true, en: true, texto: false, tecleados: true, pegados: true, pegado: true },
      });
      const borrar = idsParaAdelgazar(fotos.map((f) => ({ ...f, texto: '' })));
      if (borrar.length) await this.prisma.instantaneaRedaccion.deleteMany({ where: { id: { in: borrar } } });
    }
    return { guardadoEn: ahora.toISOString() };
  }

  async declarar(tenantId: string, tareaId: string, quien: UsuarioActual, declaracion: unknown) {
    const { alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const texto = declaracion === null ? null : sanearCuerpoNotificacion(String(declaracion ?? '')).trim().slice(0, 600) || null;
    await this.prisma.redaccionEntrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { declaracionIA: texto },
      create: { tenantId, tareaId, alumnoId, declaracionIA: texto },
    });
    return { declaracionIA: texto };
  }

  /* ── Lado del maestro: cómo se escribió ─────────────────────────────────── */

  async panel(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual) {
    const t = await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const [redaccion, intento, defensa, tutor] = await Promise.all([
      this.prisma.redaccionEntrega.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
        select: {
          declaracionIA: true,
          instantaneas: { select: { en: true, texto: false, tecleados: true, pegados: true, pegado: true } },
        },
      }),
      this.prisma.intentoEntrega.findFirst({
        where: { tareaId, alumnoId },
        orderBy: { numero: 'desc' },
        select: { id: true, texto: true, enviadoEn: true, numero: true },
      }),
      this.prisma.defensaOral.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } }),
      this.prisma.conversacionTutor.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } }, select: { mensajes: true } }),
    ]);
    const fotos = (redaccion?.instantaneas ?? []).map((f) => ({ ...f, texto: '' }));
    const textoEntregado = intento?.texto ?? '';
    const mensajesTutor = Array.isArray(tutor?.mensajes) ? (tutor!.mensajes as unknown as MensajeTutor[]) : [];
    return {
      tarea: { id: t.id, titulo: t.titulo },
      nivelIA: t.nivelIA,
      regla: t.nivelIA ? REGLA_IA[t.nivelIA] : null,
      declaracionIA: redaccion?.declaracionIA ?? null,
      entrega: intento
        ? { intentoId: intento.id, numero: intento.numero, enviadoEn: intento.enviadoEn.toISOString(), texto: textoEntregado }
        : null,
      escritaEnPlataforma: fotos.length > 0,
      resumen: resumirRedaccion(fotos),
      fragmentosPegados: textoEntregado ? fragmentosPegados(textoEntregado, fotos) : [],
      defensa: defensa
        ? {
            preguntas: limpiarPreguntas(defensa.preguntas),
            origen: defensa.origen,
            estado: defensa.estado,
            tieneAudio: !!defensa.audioLlave,
            respondidaEn: defensa.respondidaEn?.toISOString() ?? null,
            nota: defensa.nota,
          }
        : null,
      tutor: { mensajes: mensajesTutor.length },
      iaConfigurada: this.iaConfigurada(),
      aviso:
        'Estas señales sirven para mirar más de cerca, no son prueba. QuillSlate no da un porcentaje de «hecho con IA» porque esos detectores se equivocan seguido, sobre todo con alumnos que escriben en su segunda lengua.',
    };
  }

  /** Las fotos en orden, para «Ver cómo se escribió». */
  async reproduccion(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const r = await this.prisma.redaccionEntrega.findUnique({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      select: { instantaneas: { orderBy: { en: 'asc' }, select: { en: true, texto: true, pegado: true } } },
    });
    return (r?.instantaneas ?? []).map((f) => ({ en: f.en.toISOString(), texto: f.texto, pegado: !!f.pegado }));
  }

  async conversacionTutor(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const c = await this.prisma.conversacionTutor.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    return { mensajes: (c?.mensajes as unknown as MensajeTutor[]) ?? [] };
  }

  /* ── Defensa oral ───────────────────────────────────────────────────────── */

  /** Propone 3 preguntas sobre lo entregado. Con IA si la puerta está configurada; si no o si falla, del texto. */
  async proponerDefensa(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const intento = await this.prisma.intentoEntrega.findFirst({
      where: { tareaId, alumnoId },
      orderBy: { numero: 'desc' },
      select: { texto: true },
    });
    const texto = (intento?.texto ?? '').trim();
    if (!texto) {
      throw new BadRequestException(
        'La entrega no tiene texto escrito. Escribe tú las preguntas o pídelas en clase sobre su archivo.',
      );
    }
    let preguntas: string[] = [];
    let origen = 'TEXTO';
    const cliente = this.ia();
    if (cliente) {
      try {
        const r = await cliente.messages.create(
          {
            model: MODELO,
            max_tokens: 800,
            output_config: {
              effort: 'low',
              format: {
                type: 'json_schema',
                schema: {
                  type: 'object',
                  properties: { preguntas: { type: 'array', items: { type: 'string' } } },
                  required: ['preguntas'],
                  additionalProperties: false,
                },
              },
            },
            system: [{ type: 'text', text: SISTEMA_DEFENSA, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: `Entrega del alumno:\n\n${texto.slice(0, 12_000)}` }],
          },
          { headers: { 'x-proceso': 'escolar-defensa-oral' } },
        );
        if (r.stop_reason !== 'refusal' && r.stop_reason !== 'max_tokens') {
          const crudo = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
          const p = limpiarPreguntas((JSON.parse(crudo) as { preguntas?: unknown }).preguntas).slice(0, 3);
          if (p.length === 3) {
            preguntas = p;
            origen = 'IA';
          }
        }
      } catch (err) {
        this.logger.warn(`Defensa oral sin IA (respaldo por texto): ${err instanceof Error ? err.name : 'error'}`);
      }
    }
    if (preguntas.length === 0) preguntas = preguntasDesdeTexto(texto);
    const d = await this.prisma.defensaOral.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { preguntas: preguntas as unknown as Prisma.InputJsonValue, origen, estado: 'PROPUESTA' },
      create: {
        tenantId,
        tareaId,
        alumnoId,
        preguntas: preguntas as unknown as Prisma.InputJsonValue,
        origen,
        creadoPorId: quien.id,
      },
    });
    return { preguntas, origen, estado: d.estado };
  }

  async actualizarDefensa(
    tenantId: string,
    tareaId: string,
    alumnoId: string,
    quien: UsuarioActual,
    dto: { preguntas?: unknown; estado?: string; nota?: string | null },
  ) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const actual = await this.prisma.defensaOral.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    const data: Prisma.DefensaOralUncheckedUpdateInput = {};
    let preguntas = actual ? limpiarPreguntas(actual.preguntas) : [];
    if (dto.preguntas !== undefined) {
      preguntas = limpiarPreguntas(dto.preguntas);
      if (preguntas.length === 0) throw new BadRequestException('Escribe al menos una pregunta.');
      data.preguntas = preguntas as unknown as Prisma.InputJsonValue;
      data.origen = 'MAESTRO';
    }
    if (dto.estado !== undefined) {
      if (!['PEDIDA_AUDIO', 'HECHA_EN_CLASE', 'PROPUESTA'].includes(dto.estado)) throw new BadRequestException('Estado inválido.');
      data.estado = dto.estado as 'PEDIDA_AUDIO' | 'HECHA_EN_CLASE' | 'PROPUESTA';
    }
    if (dto.nota !== undefined) data.nota = dto.nota === null ? null : String(dto.nota).trim().slice(0, 2_000) || null;
    if (!actual) {
      if (preguntas.length === 0) throw new BadRequestException('Primero propón o escribe las preguntas.');
      const creada = await this.prisma.defensaOral.create({
        data: {
          tenantId,
          tareaId,
          alumnoId,
          preguntas: preguntas as unknown as Prisma.InputJsonValue,
          origen: 'MAESTRO',
          estado: (data.estado as 'PEDIDA_AUDIO' | 'HECHA_EN_CLASE' | 'PROPUESTA' | undefined) ?? 'PROPUESTA',
          nota: (data.nota as string | null | undefined) ?? null,
          creadoPorId: quien.id,
        },
      });
      return { preguntas, estado: creada.estado };
    }
    const r = await this.prisma.defensaOral.update({ where: { id: actual.id }, data });
    return { preguntas: limpiarPreguntas(r.preguntas), estado: r.estado, nota: r.nota };
  }

  /** El alumno ve las preguntas solo cuando el maestro le pidió contestar en audio. */
  async miDefensa(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const { alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const d = await this.prisma.defensaOral.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    if (!d || (d.estado !== 'PEDIDA_AUDIO' && d.estado !== 'RESPONDIDA')) return null;
    return { preguntas: limpiarPreguntas(d.preguntas), estado: d.estado, respondidaEn: d.respondidaEn?.toISOString() ?? null };
  }

  async responderDefensa(
    tenantId: string,
    tareaId: string,
    quien: UsuarioActual,
    audio: { buffer: Buffer; mimetype?: string; size?: number } | undefined,
    ahora = new Date(),
  ) {
    const { alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const d = await this.prisma.defensaOral.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    if (!d || (d.estado !== 'PEDIDA_AUDIO' && d.estado !== 'RESPONDIDA')) {
      throw new ForbiddenException('Tu maestro no te ha pedido una respuesta en audio para esta tarea.');
    }
    if (!audio?.buffer?.length) throw new BadRequestException('No llegó el audio.');
    if (audio.buffer.length > MAX_AUDIO) throw new BadRequestException('El audio pesa más de 5 MB. Graba algo más corto.');
    const tipo = tipoDeAudio(audio.buffer);
    if (!tipo) throw new BadRequestException('Ese archivo no es un audio que podamos guardar.');
    const llave = `defensas/${tenantId}/${tareaId}/${alumnoId}/${randomBytes(16).toString('hex')}`;
    await this.almacen.guardarCifrado(llave, audio.buffer);
    const anterior = d.audioLlave;
    await this.prisma.defensaOral.update({
      where: { id: d.id },
      data: { audioLlave: llave, audioTipo: tipo, audioBytes: audio.buffer.length, respondidaEn: ahora, estado: 'RESPONDIDA' },
    });
    if (anterior) await this.almacen.borrar(anterior).catch(() => undefined);
    return { estado: 'RESPONDIDA', respondidaEn: ahora.toISOString() };
  }

  async audioDeDefensa(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual) {
    await this.maestroDeLaTarea(tenantId, tareaId, quien, alumnoId);
    const d = await this.prisma.defensaOral.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    if (!d?.audioLlave) throw new NotFoundException('Todavía no hay audio.');
    const datos = await this.almacen.leerDescifrado(d.audioLlave);
    return { tipo: d.audioTipo ?? 'audio/webm', datos };
  }

  /* ── Tutor socrático ────────────────────────────────────────────────────── */

  async miTutor(tenantId: string, tareaId: string, quien: UsuarioActual) {
    const { tarea, alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    const c = await this.prisma.conversacionTutor.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    return {
      disponible: tutorDisponible(tarea.nivelIA) && this.iaConfigurada(),
      mensajes: (c?.mensajes as unknown as MensajeTutor[]) ?? [],
      restantes: Math.max(0, MAX_MENSAJES_TUTOR - (((c?.mensajes as unknown as MensajeTutor[]) ?? []).length)) / 2,
    };
  }

  async preguntarTutor(tenantId: string, tareaId: string, quien: UsuarioActual, pregunta: unknown, ahora = new Date()) {
    const { tarea, alumnoId } = await this.alumnoDeLaTarea(tenantId, tareaId, quien);
    if (!tutorDisponible(tarea.nivelIA)) {
      throw new ForbiddenException('Esta tarea es sin IA: el tutor no está disponible.');
    }
    const cliente = this.ia();
    if (!cliente) throw new ServiceUnavailableException('El tutor todavía no está encendido en tu escuela.');
    const texto = sanearCuerpoNotificacion(String(pregunta ?? '')).trim().slice(0, MAX_MENSAJE_ALUMNO);
    if (!texto) throw new BadRequestException('Escribe tu pregunta.');
    const c = await this.prisma.conversacionTutor.findUnique({ where: { tareaId_alumnoId: { tareaId, alumnoId } } });
    const historial = (c?.mensajes as unknown as MensajeTutor[]) ?? [];
    if (historial.length >= MAX_MENSAJES_TUTOR) {
      throw new ForbiddenException('Ya usaste todas las preguntas al tutor en esta tarea. Pregúntale a tu maestro.');
    }
    const regla = REGLA_IA[tarea.nivelIA as NivelIA];
    const contexto = `Tarea: ${tarea.titulo}\nInstrucciones del maestro: ${(tarea.descripcion || '(sin instrucciones)').slice(0, 3_000)}\nRegla de IA: ${regla.nombre}. ${regla.regla}`;
    const mensajes: Anthropic.MessageParam[] = [
      { role: 'user', content: contexto },
      { role: 'assistant', content: 'Entendido. ¿En qué parte de la tarea vas?' },
      ...historial.slice(-12).map((m): Anthropic.MessageParam => ({ role: m.rol === 'alumno' ? 'user' : 'assistant', content: m.texto })),
      { role: 'user', content: texto },
    ];
    let respuesta = '';
    try {
      const r = await cliente.messages.create(
        {
          model: MODELO,
          max_tokens: 700,
          output_config: { effort: 'low' },
          system: [{ type: 'text', text: SISTEMA_TUTOR, cache_control: { type: 'ephemeral' } }],
          messages: mensajes,
        },
        { headers: { 'x-proceso': 'escolar-tutor-socratico' } },
      );
      if (r.stop_reason === 'refusal') {
        respuesta = 'De eso no puedo ayudarte aquí. Si es algo que te preocupa, platícalo hoy con tu maestro o con orientación.';
      } else {
        respuesta = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
      }
    } catch (err) {
      this.logger.warn(`El tutor no respondió: ${err instanceof Error ? err.name : 'error'}`);
      throw new ServiceUnavailableException('El tutor no respondió. Intenta de nuevo en un momento.');
    }
    if (!respuesta) throw new ServiceUnavailableException('El tutor no respondió. Intenta de nuevo en un momento.');
    const nuevos: MensajeTutor[] = [
      ...historial,
      { rol: 'alumno', texto, en: ahora.toISOString() },
      { rol: 'tutor', texto: respuesta.slice(0, 2_000), en: new Date().toISOString() },
    ];
    await this.prisma.conversacionTutor.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { mensajes: nuevos as unknown as Prisma.InputJsonValue },
      create: { tenantId, tareaId, alumnoId, mensajes: nuevos as unknown as Prisma.InputJsonValue },
    });
    return { mensajes: nuevos, restantes: Math.max(0, MAX_MENSAJES_TUTOR - nuevos.length) / 2 };
  }
}

/** Tipo real de un audio por sus primeros bytes (no por lo que diga el navegador). */
export function tipoDeAudio(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (b.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg';
  if (b.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4';
  if (b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  return null;
}
