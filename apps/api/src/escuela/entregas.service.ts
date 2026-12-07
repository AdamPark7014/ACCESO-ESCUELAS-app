import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenArchivosService } from './archivos/almacen';
import { AntivirusService } from './archivos/antivirus';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { DocentesService } from './docentes.service';
import { exigirGrupoIdEnAlcance } from './alcance-direccion';
import { redondearCalificacion, validarCalificacion } from './dominio/boleta';
import {
  MAX_ARCHIVOS_POR_INTENTO,
  MAX_BYTES_ARCHIVO,
  TIPOS_PERMITIDOS,
  calificacionQueCuenta,
  puedeEnviarIntento,
  tipoAceptado,
  type CuentaIntento,
} from './dominio/intento';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import { calificarConRubrica } from './dominio/rubrica';
import { visiblePorUnidad } from './dominio/unidades';
import { inscritosEn } from './inscripcion-seccion';

/** Lo mínimo de un archivo recibido por multer (memoria). */
export interface ArchivoSubido {
  originalname: string;
  size: number;
  buffer: Buffer;
}

const MENSAJE_RECHAZO = {
  AUN_NO_ABRE: 'La tarea todavía no abre.',
  CERRADA: 'La tarea ya cerró y no acepta entregas.',
  SIN_INTENTOS: 'Ya usaste todos tus intentos de esta tarea.',
} as const;

const ROLES_PLANTEL = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

/**
 * busboy (multer 2) decodifica el nombre del archivo como latin1: «Ñandú.pdf»
 * llega con mojibake. Si al reinterpretarlo sale UTF-8 válido, ese es el nombre.
 */
export function nombreEnUtf8(nombre: string): string {
  const reinterpretado = Buffer.from(nombre, 'latin1').toString('utf8');
  return reinterpretado.includes('\uFFFD') ? nombre : reinterpretado;
}

/**
 * Fase 2 — entregas reales: intentos con archivo o texto, recibo, prórrogas
 * y calificación por intento. `Entrega` sigue siendo el resumen que leen la
 * bandeja del docente, el portal de familia y la boleta.
 */
@Injectable()
export class EntregasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacen: AlmacenArchivosService,
    private readonly antivirus: AntivirusService,
    private readonly docentes: DocentesService,
    /** A-01 — avisa a la familia; opcional por la misma razón que en `LmsService`. */
    @Optional() private readonly avisosAcademicos?: AvisosAcademicosService,
  ) {}

  /**
   * A-01 — corre `accion` (que califica) y, si lo que la familia ve de la
   * entrega cambió, le avisa. Se lee la vista de la familia ANTES: es lo que
   * permite no avisar dos veces la misma nota y sí avisar la corregida.
   * Si lo que se guardó fue solo un borrador, la vista no cambia y no hay aviso.
   */
  private async avisandoCalificacion<T>(
    tenantId: string,
    tareaId: string,
    alumnoId: string,
    accion: () => Promise<T>,
  ): Promise<T> {
    const avisos = this.avisosAcademicos;
    if (!avisos) return accion();
    const antes = await avisos.vistaDeLaFamilia(tareaId, alumnoId);
    const resultado = await accion();
    await avisos.calificaciones(tenantId, tareaId, [{ alumnoId, antes }]);
    return resultado;
  }

  async tareaDelPlantel(tenantId: string, tareaId: string) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      include: {
        curso: { select: { id: true, grupoId: true } },
        cuestionario: { select: { id: true } },
        unidad: { select: { publicaEn: true } },
      },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    return tarea;
  }

  /**
   * De quién es el intento: el alumno con su sesión, el tutor por su hijo, y
   * en ambos casos el alumno tiene que estar en el grupo del curso.
   */
  async alumnoQueEntrega(
    tenantId: string,
    quien: UsuarioActual,
    /** Bloque 3: el curso de la tarea; el alumno tiene que estar inscrito en él (antes: ser de su grupo). */
    cursoId: string,
    alumnoIdPedido?: string,
  ): Promise<string> {
    let alumnoId: string | undefined;
    if (quien.rol === 'ALUMNO') {
      if (!quien.alumnoId || (alumnoIdPedido && alumnoIdPedido !== quien.alumnoId)) {
        throw new ForbiddenException('Solo puedes entregar tus propias tareas');
      }
      alumnoId = quien.alumnoId;
    } else if (quien.rol === 'TUTOR') {
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: quien.id },
        select: { tutorId: true },
      });
      const relacion =
        usuario?.tutorId && alumnoIdPedido
          ? await this.prisma.relacionTutorAlumno.findUnique({
              where: {
                tutorId_alumnoId: {
                  tutorId: usuario.tutorId,
                  alumnoId: alumnoIdPedido,
                },
              },
            })
          : null;
      if (!relacion) throw new ForbiddenException('Ese alumno no está vinculado a tu expediente');
      alumnoId = alumnoIdPedido;
    } else {
      throw new ForbiddenException('Las entregas las manda el alumno o su familia.');
    }
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true, ...inscritosEn(cursoId) },
      select: { id: true },
    });
    if (!alumno) throw new ForbiddenException('Esa tarea no es del grupo del alumno');
    return alumno.id;
  }

  /** Tamaño, tipo real y antivirus. También lo usa el material de clase. */
  async verificarArchivos(archivos: ArchivoSubido[]) {
    if (archivos.length > MAX_ARCHIVOS_POR_INTENTO) {
      throw new BadRequestException(`Máximo ${MAX_ARCHIVOS_POR_INTENTO} archivos por entrega.`);
    }
    const listos: Array<{
      nombre: string;
      tipo: string;
      datos: Buffer;
      revision: 'LIMPIO' | 'SIN_REVISAR';
    }> = [];
    for (const a of archivos) {
      if (a.size > MAX_BYTES_ARCHIVO || a.buffer.length > MAX_BYTES_ARCHIVO) {
        throw new BadRequestException(`«${a.originalname}» pasa de 25 MB.`);
      }
      const tipo = tipoAceptado(a.buffer, a.originalname);
      if (!tipo) {
        throw new UnprocessableEntityException(
          `«${a.originalname}» no es un tipo aceptado (PDF, imagen, Word, Excel, PowerPoint, audio o video).`,
        );
      }
      const r = await this.antivirus.revisar(a.buffer);
      if (r.estado === 'INFECTADO') {
        throw new UnprocessableEntityException(
          `«${a.originalname}» trae un virus y no se recibió.`,
        );
      }
      const nombre = sanearCuerpoNotificacion(nombreEnUtf8(a.originalname))
        .replace(/[\\/\0]/g, '_')
        .slice(0, 180);
      listos.push({ nombre, tipo, datos: a.buffer, revision: r.estado });
    }
    return listos;
  }

  async enviar(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    dto: { alumnoId?: string; texto?: string },
    archivos: ArchivoSubido[],
    ahora = new Date(),
  ) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    const alumnoId = await this.alumnoQueEntrega(
      tenantId,
      quien,
      tarea.curso.id,
      dto.alumnoId,
    );
    // Tanda 2: una tarea de una unidad sin publicar no existe para el alumno.
    if (!visiblePorUnidad(tarea, ahora)) throw new NotFoundException('Tarea no encontrada');

    if (tarea.cuestionario) {
      throw new BadRequestException('Esta tarea es un cuestionario: se contesta en línea.');
    }
    if (tarea.tipoEntrega === 'PAPEL') {
      throw new BadRequestException('Esta tarea se entrega en papel; la registra el maestro.');
    }
    const texto = dto.texto
      ? sanearCuerpoNotificacion(String(dto.texto)).trim().slice(0, 20_000)
      : '';
    if (tarea.tipoEntrega === 'ARCHIVO' && archivos.length === 0) {
      throw new BadRequestException('Esta tarea pide al menos un archivo.');
    }
    if (tarea.tipoEntrega === 'TEXTO' && !texto)
      throw new BadRequestException('Esta tarea pide una respuesta escrita.');
    if (!texto && archivos.length === 0) throw new BadRequestException('La entrega está vacía.');

    const [previos, devueltos, excepcion] = await Promise.all([
      this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId } }),
      this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId, estado: 'DEVUELTO' } }),
      this.prisma.excepcionTarea.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
      }),
    ]);
    const v = puedeEnviarIntento(tarea, previos, ahora, excepcion, devueltos);
    if (!v.permitido)
      throw new ForbiddenException({
        error: v.motivo,
        message: MENSAJE_RECHAZO[v.motivo],
      });

    const listos = await this.verificarArchivos(archivos);
    const llaves = listos.map(
      () => `entregas/${tenantId}/${tareaId}/${alumnoId}/${randomBytes(16).toString('hex')}`,
    );
    // 64 bits: sin choques en la vida del plantel. «7F3A-91C2-04BD-E615».
    const recibo = randomBytes(8)
      .toString('hex')
      .toUpperCase()
      .replace(/(.{4})(?=.)/g, '$1-');
    try {
      // Dentro del try: si falla el archivo k, los 0..k-1 ya subidos se borran abajo.
      for (let i = 0; i < listos.length; i++) {
        await this.almacen.guardarCifrado(llaves[i], listos[i].datos);
      }
      const intento = await this.prisma.$transaction(async (tx) => {
        const creado = await tx.intentoEntrega.create({
          data: {
            tareaId,
            alumnoId,
            numero: v.numero,
            texto: texto || null,
            enviadoEn: ahora,
            tarde: v.tarde,
            recibo,
            enviadoPorId: quien.id,
            archivos: {
              create: listos.map((a, i) => ({
                llave: llaves[i],
                nombre: a.nombre,
                tipo: a.tipo,
                bytes: a.datos.length,
                sha256: createHash('sha256').update(a.datos).digest('hex'),
                revision: a.revision,
              })),
            },
          },
          include: {
            archivos: {
              select: {
                id: true,
                nombre: true,
                tipo: true,
                bytes: true,
                revision: true,
              },
            },
          },
        });
        await tx.entrega.upsert({
          where: { tareaId_alumnoId: { tareaId, alumnoId } },
          // Si estaba exento y entregó igual, ya es una entrega de verdad.
          update: { enviadaEn: ahora, registradaPorId: quien.id, creadaPorExencion: false },
          create: {
            tareaId,
            alumnoId,
            enviadaEn: ahora,
            registradaPorId: quien.id,
          },
        });
        return creado;
      });
      return { ...intento, restantes: v.restantes };
    } catch (e) {
      // Si la base no aceptó el intento (p. ej. dos envíos a la vez con el mismo
      // número), los archivos ya subidos no se quedan huérfanos en el almacén.
      await Promise.all(llaves.map((l) => this.almacen.borrar(l).catch(() => undefined)));
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ForbiddenException('Ya se estaba enviando otro intento. Revisa tus entregas.');
      }
      throw e;
    }
  }

  /** Quién puede ver los intentos de un alumno en una tarea. */
  private async exigirLectura(
    tenantId: string,
    quien: UsuarioActual,
    tarea: { curso: { id: string; grupoId: string | null } },
    alumnoId: string,
  ) {
    if (ROLES_PLANTEL.has(quien.rol)) {
      // Dirección con nivel o carrera: solo las entregas de sus grupos.
      await exigirGrupoIdEnAlcance(this.prisma, tenantId, quien, tarea.curso.grupoId);
      return;
    }
    if (quien.rol === 'DOCENTE') {
      if (await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien)) return;
      throw new ForbiddenException('Solo ves las entregas de los cursos que das.');
    }
    if (quien.rol === 'ALUMNO' || quien.rol === 'TUTOR') {
      await this.alumnoQueEntrega(tenantId, quien, tarea.curso.id, alumnoId);
      return;
    }
    throw new ForbiddenException();
  }

  async listar(tenantId: string, quien: UsuarioActual, tareaId: string, alumnoIdPedido?: string) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    const alumnoId = quien.rol === 'ALUMNO' ? (quien.alumnoId ?? '') : (alumnoIdPedido ?? '');
    if (!alumnoId) throw new BadRequestException('Indica el alumno.');
    await this.exigirLectura(tenantId, quien, tarea, alumnoId);
    const [intentos, excepcion] = await Promise.all([
      this.prisma.intentoEntrega.findMany({
        where: { tareaId, alumnoId },
        orderBy: { numero: 'asc' },
        include: {
          evaluaciones: {
            select: {
              criterioId: true,
              // El nivel elegido: la bandeja lo marca para corregir un solo criterio.
              nivelId: true,
              puntos: true,
              comentario: true,
              criterio: { select: { nombre: true, maxPuntos: true } },
              nivel: { select: { nombre: true } },
            },
          },
          archivos: {
            select: {
              id: true,
              nombre: true,
              tipo: true,
              bytes: true,
              revision: true,
            },
          },
        },
      }),
      this.prisma.excepcionTarea.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
      }),
    ]);
    // Lo que no se ha publicado no sale de aquí para el alumno ni su familia:
    // ni la nota en borrador, ni el comentario, ni los niveles de la rúbrica. Con las notas en borrador
    // (`notasEnBorrador`) una rúbrica a medias no deja ninguna nota en borrador todavía, pero sus niveles y
    // comentarios ya están guardados: tampoco salen hasta publicar (A-03, 05-12-2026).
    const familia = quien.rol === 'ALUMNO' || quien.rol === 'TUTOR';
    const visibles = familia
      ? intentos.map(({ calificacionBorrador, observacionBorrador, ...i }) => ({
          ...i,
          evaluaciones:
            i.calificacion === null &&
            (calificacionBorrador !== null ||
              observacionBorrador !== null ||
              (tarea.notasEnBorrador && i.estado !== 'DEVUELTO'))
              ? []
              : i.evaluaciones,
        }))
      : intentos;
    return {
      intentos: visibles,
      excepcion,
      puede:
        tarea.tipoEntrega === 'PAPEL'
          ? null
          : puedeEnviarIntento(
              tarea,
              intentos.length,
              new Date(),
              excepcion,
              intentos.filter((i) => i.estado === 'DEVUELTO').length,
            ),
    };
  }

  async descargar(tenantId: string, quien: UsuarioActual, archivoId: string) {
    const archivo = await this.prisma.archivoEntrega.findFirst({
      where: { id: archivoId, intento: { tarea: { curso: { tenantId } } } },
      include: {
        intento: {
          include: {
            tarea: {
              include: { curso: { select: { id: true, grupoId: true } } },
            },
          },
        },
      },
    });
    if (!archivo) throw new NotFoundException('Archivo no encontrado');
    await this.exigirLectura(tenantId, quien, archivo.intento.tarea, archivo.intento.alumnoId);
    const datos = await this.almacen.leerDescifrado(archivo.llave);
    // La huella guardada al recibirlo tiene que coincidir con lo que sale del almacén.
    if (createHash('sha256').update(datos).digest('hex') !== archivo.sha256) {
      throw new UnprocessableEntityException('El archivo no coincide con el que se entregó.');
    }
    return { nombre: archivo.nombre, tipo: archivo.tipo, datos };
  }

  /** Calificar, comentar o devolver un intento; recalcula la nota que cuenta. */
  async calificar(
    tenantId: string,
    quien: UsuarioActual,
    intentoId: string,
    dto: {
      calificacion?: number | string | null;
      observacion?: string | null;
      devolver?: boolean;
    },
  ) {
    const intento = await this.prisma.intentoEntrega.findFirst({
      where: { id: intentoId, tarea: { curso: { tenantId } } },
      include: {
        tarea: { include: { curso: { select: { id: true, grupoId: true } } } },
      },
    });
    if (!intento) throw new NotFoundException('Intento no encontrado');
    if (!(await this.docentes.puedeConCurso(tenantId, intento.tarea.curso.id, quien))) {
      throw new ForbiddenException('Solo califica quien da el curso o dirección.');
    }
    let calificacion = intento.calificacion;
    if (dto.calificacion !== undefined) {
      if (dto.calificacion === null) calificacion = null;
      else {
        const l = validarCalificacion(dto.calificacion);
        if (!l.ok) throw new BadRequestException(l.mensaje);
        calificacion = redondearCalificacion(l.valor);
      }
    }
    const observacion =
      dto.observacion === undefined
        ? intento.observacion
        : dto.observacion
          ? sanearCuerpoNotificacion(String(dto.observacion)).trim().slice(0, 1000) || null
          : null;
    // Devuelto se queda devuelto aunque se corrija la nota o el texto: solo
    // `devolver: false` explícito se lo reabre al maestro. Antes cualquier
    // «Guardar» lo regresaba a ENVIADO y el alumno perdía la corrección
    // (auditoría 02-12-2026).
    const sigueDevuelto =
      dto.devolver === true || (intento.estado === 'DEVUELTO' && dto.devolver !== false);
    if (dto.devolver === true && !observacion) {
      throw new BadRequestException('Para devolverla, escribe qué tiene que corregir.');
    }
    // Notas en borrador: la nota y el comentario se guardan aparte y nadie más
    // los ve hasta publicar. Devolver sí es inmediato: es pedir una corrección.
    if (intento.tarea.notasEnBorrador && !sigueDevuelto) {
      return this.prisma.intentoEntrega.update({
        where: { id: intento.id },
        data: {
          calificacionBorrador: dto.calificacion !== undefined ? calificacion : intento.calificacionBorrador,
          observacionBorrador: dto.observacion !== undefined ? observacion : intento.observacionBorrador,
        },
      });
    }
    const estado = sigueDevuelto ? 'DEVUELTO' : calificacion !== null ? 'CALIFICADO' : 'ENVIADO';
    const revisado = calificacion !== null || observacion !== null || sigueDevuelto;

    // Intento y resumen en una transacción: dos docentes a la vez no dejan un
    // resumen que no corresponde a los intentos.
    const guardar = () => this.prisma.$transaction(async (tx) => {
      const actualizado = await tx.intentoEntrega.update({
        where: { id: intento.id },
        data: {
          calificacion,
          observacion,
          estado,
          calificadoEn: revisado ? new Date() : null,
          calificadoPorId: revisado ? quien.id : null,
        },
      });
      await this.recalcularResumen(
        tx as never,
        intento.tareaId,
        intento.alumnoId,
        intento.tarea.cuentaIntento as CuentaIntento,
        quien.id,
      );
      return actualizado;
    });
    return this.avisandoCalificacion(tenantId, intento.tareaId, intento.alumnoId, guardar);
  }

  private async pendientesDePublicar(tareaId: string) {
    const [i, e] = await Promise.all([
      this.prisma.intentoEntrega.count({
        where: { tareaId, OR: [{ calificacionBorrador: { not: null } }, { observacionBorrador: { not: null } }] },
      }),
      this.prisma.entrega.count({
        where: { tareaId, OR: [{ calificacionBorrador: { not: null } }, { observacionBorrador: { not: null } }] },
      }),
    ]);
    return i + e;
  }

  /**
   * Publica las notas en borrador de una tarea: pasan a la nota visible, se
   * recalcula el resumen de cada alumno y el borrador se vacía. Idempotente:
   * publicar sin nada pendiente no cambia nada.
   */
  async publicarNotas(tenantId: string, quien: UsuarioActual, tareaId: string) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException('Publica las notas quien da el curso o dirección.');
    }
    const ahora = new Date();
    const r = await this.prisma.$transaction(async (tx) => {
      const intentos = await tx.intentoEntrega.findMany({
        where: { tareaId, OR: [{ calificacionBorrador: { not: null } }, { observacionBorrador: { not: null } }] },
      });
      const alumnos = new Set<string>();
      for (const i of intentos) {
        const calificacion = i.calificacionBorrador ?? i.calificacion;
        const observacion = i.observacionBorrador ?? i.observacion;
        await tx.intentoEntrega.update({
          where: { id: i.id },
          data: {
            calificacion,
            observacion,
            estado: i.estado === 'DEVUELTO' ? 'DEVUELTO' : calificacion !== null ? 'CALIFICADO' : i.estado,
            calificadoEn: ahora,
            calificadoPorId: quien.id,
            calificacionBorrador: null,
            observacionBorrador: null,
          },
        });
        alumnos.add(i.alumnoId);
      }
      for (const alumnoId of alumnos) {
        await this.recalcularResumen(tx as never, tareaId, alumnoId, tarea.cuentaIntento as CuentaIntento, quien.id);
      }
      const papel = await tx.entrega.findMany({
        where: { tareaId, OR: [{ calificacionBorrador: { not: null } }, { observacionBorrador: { not: null } }] },
      });
      for (const e of papel) {
        await tx.entrega.update({
          where: { id: e.id },
          data: {
            calificacion: e.calificacionBorrador ?? e.calificacion,
            observacion: e.observacionBorrador ?? e.observacion,
            calificadaEn: ahora,
            calificadaPorId: quien.id,
            calificacionBorrador: null,
            observacionBorrador: null,
          },
        });
      }
      return {
        publicadas: alumnos.size + papel.length,
        alumnoIds: [...new Set([...alumnos, ...papel.map((e) => e.alumnoId)])],
      };
    });
    // A-01 — lo que estaba en borrador ya es visible: un aviso por familia.
    await this.avisosAcademicos?.calificacionesPublicadas(tenantId, tareaId, r.alumnoIds);
    return { publicadas: r.publicadas };
  }

  /**
   * El resumen (`Entrega`: lo que ven boleta, bandeja y familia) sale de los
   * intentos: los devueltos no cuentan, la nota sigue la regla de la tarea y la
   * retroalimentación es la del último intento comentado.
   */
  async recalcularResumen(
    tx: PrismaService,
    tareaId: string,
    alumnoId: string,
    regla: CuentaIntento,
    porId: string | null,
  ) {
    const intentos = await tx.intentoEntrega.findMany({
      where: { tareaId, alumnoId },
      orderBy: { numero: 'asc' },
      select: { calificacion: true, observacion: true, estado: true, enviadoEn: true },
    });
    if (intentos.length === 0) return;
    const vigentes = intentos.filter((i) => i.estado !== 'DEVUELTO');
    const calificacion = calificacionQueCuenta(
      vigentes.map((i) => i.calificacion),
      regla,
    );
    const observacion = [...intentos].reverse().find((i) => i.observacion)?.observacion ?? null;
    const revisada = calificacion !== null || observacion !== null;
    const ultimo = intentos[intentos.length - 1];
    await tx.entrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: {
        calificacion,
        observacion,
        calificadaEn: revisada ? new Date() : null,
        calificadaPorId: revisada ? porId : null,
      },
      create: {
        tareaId,
        alumnoId,
        enviadaEn: ultimo.enviadoEn,
        calificacion,
        observacion,
        calificadaEn: revisada ? new Date() : null,
        calificadaPorId: revisada ? porId : null,
      },
    });
  }

  async fijarExcepcion(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    alumnoId: string,
    dto: { venceEn?: string | null; intentosExtra?: number; motivo?: string },
  ) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException('Solo da prórrogas quien da el curso o dirección.');
    }
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, ...inscritosEn(tarea.curso.id) },
      select: { id: true },
    });
    if (!alumno) throw new NotFoundException('El alumno no es de este curso.');
    const motivo = sanearCuerpoNotificacion(String(dto.motivo ?? ''))
      .trim()
      .slice(0, 300);
    if (!motivo) throw new BadRequestException('Escribe el motivo de la prórroga.');
    // Lo que no se manda se conserva: dar fecha no borra los intentos extra, ni al revés.
    const previa = await this.prisma.excepcionTarea.findUnique({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
    });
    const venceEn =
      dto.venceEn === undefined
        ? (previa?.venceEn ?? null)
        : dto.venceEn
          ? new Date(dto.venceEn)
          : null;
    if (venceEn && Number.isNaN(venceEn.getTime()))
      throw new BadRequestException('Fecha inválida.');
    const intentosExtra =
      dto.intentosExtra === undefined
        ? (previa?.intentosExtra ?? 0)
        : Math.max(0, Math.min(10, Math.trunc(Number(dto.intentosExtra)) || 0));
    if (!venceEn && intentosExtra === 0) {
      throw new BadRequestException('La prórroga necesita una fecha nueva o intentos extra.');
    }
    return this.prisma.excepcionTarea.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { venceEn, intentosExtra, motivo, autorizadoPorId: quien.id },
      create: {
        tareaId,
        alumnoId,
        venceEn,
        intentosExtra,
        motivo,
        autorizadoPorId: quien.id,
      },
    });
  }

  async quitarExcepcion(tenantId: string, quien: UsuarioActual, tareaId: string, alumnoId: string) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException();
    }
    await this.prisma.excepcionTarea.deleteMany({
      where: { tareaId, alumnoId },
    });
    return { quitada: true };
  }

  /** Reglas de entrega de una tarea (fechas, intentos, qué intento cuenta). */
  async fijarReglas(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    dto: {
      puntos?: number | null;
      abreEn?: string | null;
      venceEn?: string | null;
      cierraEn?: string | null;
      intentosMax?: number | null;
      aceptaTarde?: boolean;
      cuentaIntento?: string;
      tipoEntrega?: string;
      notasEnBorrador?: boolean;
    },
  ) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    if (!(await this.docentes.puedeConCurso(tenantId, tarea.curso.id, quien))) {
      throw new ForbiddenException('Solo cambia la tarea quien da el curso o dirección.');
    }
    if (dto.notasEnBorrador === false && tarea.notasEnBorrador && (await this.pendientesDePublicar(tareaId)) > 0) {
      throw new ConflictException('Hay notas en borrador sin publicar: publícalas antes de quitar el borrador.');
    }
    const fecha = (v: string | null | undefined) => {
      if (v === undefined) return undefined;
      if (v === null || v === '') return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw new BadRequestException('Fecha inválida.');
      return d;
    };
    const data: Record<string, unknown> = {};
    const abreEn = fecha(dto.abreEn);
    const venceEn = fecha(dto.venceEn);
    const cierraEn = fecha(dto.cierraEn);
    if (abreEn !== undefined) data.abreEn = abreEn;
    if (venceEn !== undefined) data.venceEn = venceEn;
    if (cierraEn !== undefined) data.cierraEn = cierraEn;
    // `undefined` = no se toca; `null` = se borra. Validar con el valor que quedará.
    const a = (abreEn !== undefined ? abreEn : tarea.abreEn)?.getTime();
    const ve = (venceEn !== undefined ? venceEn : tarea.venceEn)?.getTime();
    const ci = (cierraEn !== undefined ? cierraEn : tarea.cierraEn)?.getTime();
    if (a && ve && a >= ve)
      throw new BadRequestException('La tarea tiene que abrir antes de vencer.');
    if (ve && ci && ci < ve)
      throw new BadRequestException('El cierre no puede ser antes del vencimiento.');
    if (dto.puntos !== undefined) {
      if (dto.puntos !== null && !(Number(dto.puntos) > 0 && Number(dto.puntos) <= 1000)) {
        throw new BadRequestException('Los puntos van de 1 a 1000.');
      }
      data.puntos = dto.puntos === null ? null : Number(dto.puntos);
    }
    if (dto.intentosMax !== undefined) {
      if (
        dto.intentosMax !== null &&
        !(Number.isInteger(dto.intentosMax) && dto.intentosMax >= 1 && dto.intentosMax <= 20)
      ) {
        throw new BadRequestException('Los intentos van de 1 a 20, o sin límite.');
      }
      data.intentosMax = dto.intentosMax;
    }
    if (dto.aceptaTarde !== undefined) data.aceptaTarde = Boolean(dto.aceptaTarde);
    if (dto.cuentaIntento !== undefined) {
      if (!['ULTIMO', 'MEJOR', 'PROMEDIO'].includes(dto.cuentaIntento))
        throw new BadRequestException('Regla inválida.');
      data.cuentaIntento = dto.cuentaIntento;
    }
    if (dto.notasEnBorrador !== undefined) data.notasEnBorrador = Boolean(dto.notasEnBorrador);
    if (dto.tipoEntrega !== undefined) {
      if (!['ARCHIVO', 'TEXTO', 'AMBOS', 'PAPEL'].includes(dto.tipoEntrega))
        throw new BadRequestException('Tipo inválido.');
      data.tipoEntrega = dto.tipoEntrega;
    }
    return this.prisma.$transaction(async (tx) => {
      const actualizada = await tx.tarea.update({ where: { id: tareaId }, data });
      // Cambiar qué intento cuenta recalcula de una vez los resúmenes de todos.
      if (data.cuentaIntento && data.cuentaIntento !== tarea.cuentaIntento) {
        const alumnos = await tx.intentoEntrega.findMany({
          where: { tareaId },
          distinct: ['alumnoId'],
          select: { alumnoId: true },
        });
        for (const { alumnoId } of alumnos) {
          await this.recalcularResumen(
            tx as never,
            tareaId,
            alumnoId,
            data.cuentaIntento as CuentaIntento,
            quien.id,
          );
        }
      }
      return actualizada;
    });
  }

  /**
   * Se corre ANTES de que multer lea el cuerpo (desde un guard): una tarea
   * cerrada, sin intentos o de otro grupo se rechaza sin cargar 125 MB en
   * memoria (auditoría 02-12-2026).
   */
  async prevalidar(
    tenantId: string,
    quien: UsuarioActual,
    tareaId: string,
    alumnoIdPedido?: string,
  ) {
    const tarea = await this.tareaDelPlantel(tenantId, tareaId);
    const alumnoId = await this.alumnoQueEntrega(
      tenantId,
      quien,
      tarea.curso.id,
      alumnoIdPedido,
    );
    if (tarea.cuestionario) {
      throw new BadRequestException('Esta tarea es un cuestionario: se contesta en línea.');
    }
    if (tarea.tipoEntrega === 'PAPEL') {
      throw new BadRequestException('Esta tarea se entrega en papel; la registra el maestro.');
    }
    const [previos, devueltos, excepcion] = await Promise.all([
      this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId } }),
      this.prisma.intentoEntrega.count({ where: { tareaId, alumnoId, estado: 'DEVUELTO' } }),
      this.prisma.excepcionTarea.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
      }),
    ]);
    const v = puedeEnviarIntento(tarea, previos, new Date(), excepcion, devueltos);
    if (!v.permitido) {
      throw new ForbiddenException({ error: v.motivo, message: MENSAJE_RECHAZO[v.motivo] });
    }
    return true;
  }

  // ── Rúbrica por niveles ────────────────────────────────────────────────

  /** Quién escribe una rúbrica: la de un curso, quien lo da; la del plantel, dirección. */
  private async exigirRubricaEscribible(tenantId: string, quien: UsuarioActual, rubricaId: string) {
    const rubrica = await this.prisma.rubrica.findFirst({
      where: { id: rubricaId, tenantId },
      select: { id: true, cursoId: true },
    });
    if (!rubrica) throw new NotFoundException('Rúbrica no encontrada');
    if (rubrica.cursoId) {
      if (!(await this.docentes.puedeConCurso(tenantId, rubrica.cursoId, quien))) {
        throw new ForbiddenException('Solo cambia la rúbrica quien da el curso o dirección.');
      }
    } else if (!ROLES_PLANTEL.has(quien.rol)) {
      throw new ForbiddenException('Las rúbricas del plantel solo las cambia dirección.');
    }
    return rubrica;
  }

  async agregarNivel(
    tenantId: string,
    quien: UsuarioActual,
    rubricaId: string,
    criterioId: string,
    dto: { nombre?: string; puntos?: number; descripcion?: string; orden?: number },
  ) {
    await this.exigirRubricaEscribible(tenantId, quien, rubricaId);
    const criterio = await this.prisma.criterioRubrica.findFirst({
      where: { id: criterioId, rubricaId },
      select: { id: true, maxPuntos: true },
    });
    if (!criterio) throw new NotFoundException('Criterio no encontrado en esta rúbrica.');
    const nombre = sanearCuerpoNotificacion(String(dto.nombre ?? ''))
      .trim()
      .slice(0, 60);
    if (!nombre) throw new BadRequestException('El nivel necesita un nombre.');
    const puntos = dto.puntos === null || dto.puntos === undefined ? NaN : Number(dto.puntos);
    if (!Number.isFinite(puntos) || puntos < 0 || puntos > criterio.maxPuntos) {
      throw new BadRequestException(`Los puntos del nivel van de 0 a ${criterio.maxPuntos}.`);
    }
    return this.prisma.nivelRubrica.create({
      data: {
        criterioId,
        nombre,
        puntos,
        descripcion: sanearCuerpoNotificacion(String(dto.descripcion ?? ''))
          .trim()
          .slice(0, 400),
        orden: Number.isInteger(dto.orden) ? Number(dto.orden) : 0,
      },
    });
  }

  /**
   * Califica un intento con la rúbrica de su tarea, criterio por criterio. Si
   * la rúbrica queda completa, su resultado es la calificación del intento.
   */
  async calificarIntentoConRubrica(
    tenantId: string,
    quien: UsuarioActual,
    intentoId: string,
    dto: { criterios?: Array<{ criterioId: string; nivelId: string; comentario?: string | null }> },
  ) {
    const intento = await this.prisma.intentoEntrega.findFirst({
      where: { id: intentoId, tarea: { curso: { tenantId } } },
      include: { tarea: { include: { curso: { select: { id: true, grupoId: true } } } } },
    });
    if (!intento) throw new NotFoundException('Intento no encontrado');
    if (!(await this.docentes.puedeConCurso(tenantId, intento.tarea.curso.id, quien))) {
      throw new ForbiddenException('Solo califica quien da el curso o dirección.');
    }
    if (!intento.tarea.rubricaId) throw new BadRequestException('Esta tarea no tiene rúbrica.');
    const criterios = await this.prisma.criterioRubrica.findMany({
      where: { rubricaId: intento.tarea.rubricaId },
      select: {
        id: true,
        nombre: true,
        maxPuntos: true,
        niveles: { select: { id: true, puntos: true } },
      },
    });
    const elecciones = Array.isArray(dto.criterios)
      ? dto.criterios.map((c) => ({
          criterioId: String(c?.criterioId ?? ''),
          nivelId: String(c?.nivelId ?? ''),
          comentario: c?.comentario == null ? null : sanearCuerpoNotificacion(String(c.comentario)),
        }))
      : [];
    // Corregir un solo criterio no borra los demás: lo enviado se suma a lo ya
    // evaluado, y la completitud se mide con todo (auditoría 02-12-2026).
    const previas = await this.prisma.evaluacionCriterio.findMany({
      where: { intentoId, criterioId: { in: criterios.map((c) => c.id) }, nivelId: { not: null } },
      select: { criterioId: true, nivelId: true, comentario: true },
    });
    const enviados = new Set(elecciones.map((e) => e.criterioId));
    const todas = [
      ...previas
        .filter((p) => !enviados.has(p.criterioId))
        .map((p) => ({
          criterioId: p.criterioId,
          nivelId: p.nivelId as string,
          comentario: p.comentario,
        })),
      ...elecciones,
    ];
    // Un criterio sin niveles no se puede elegir: no debe impedir que la
    // rúbrica quede completa ni que salga la nota.
    const conNiveles = criterios.filter((c) => (c.niveles ?? []).length > 0);
    const r = calificarConRubrica(conNiveles, todas.filter((t) => conNiveles.some((c) => c.id === t.criterioId)));
    if (!r.ok) throw new BadRequestException(r.error);

    const guardar = () => this.prisma.$transaction(async (tx) => {
      // Si la tarea cambió de rúbrica, las evaluaciones de la anterior se quitan.
      await tx.evaluacionCriterio.deleteMany({
        where: { intentoId, criterioId: { notIn: criterios.map((c) => c.id) } },
      });
      for (const e of r.evaluaciones) {
        await tx.evaluacionCriterio.upsert({
          where: { intentoId_criterioId: { intentoId, criterioId: e.criterioId } },
          update: { nivelId: e.nivelId, puntos: e.puntos, comentario: e.comentario },
          create: { intentoId, ...e },
        });
      }
      const enBorrador = intento.tarea.notasEnBorrador && intento.estado !== 'DEVUELTO';
      const actualizado = await tx.intentoEntrega.update({
        where: { id: intentoId },
        data:
          r.calificacion === null
            ? {}
            : enBorrador
              ? { calificacionBorrador: r.calificacion }
              : {
                calificacion: r.calificacion,
                // Un intento devuelto sigue devuelto aunque se califique con la rúbrica.
                estado: intento.estado === 'DEVUELTO' ? 'DEVUELTO' : 'CALIFICADO',
                calificadoEn: new Date(),
                calificadoPorId: quien.id,
              },
      });
      if (r.calificacion !== null) {
        await this.recalcularResumen(
          tx as never,
          intento.tareaId,
          intento.alumnoId,
          intento.tarea.cuentaIntento as CuentaIntento,
          quien.id,
        );
      }
      return { intento: actualizado, completa: r.completa, calificacion: r.calificacion };
    });
    return this.avisandoCalificacion(tenantId, intento.tareaId, intento.alumnoId, guardar);
  }
}

export { TIPOS_PERMITIDOS };
