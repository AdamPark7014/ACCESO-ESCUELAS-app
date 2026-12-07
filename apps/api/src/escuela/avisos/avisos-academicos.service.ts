import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { alumnoVeSuBoleta } from '@escuela/dominio';
import {
  avisoBoleta,
  avisoBoletaAlumno,
  avisoCalificacion,
  avisoCalificacionAlumno,
  avisoMensajeDelMaestro,
  avisoMensajeDelMaestroAlumno,
  avisoTareaNueva,
  avisoTareaNuevaAlumno,
  claveAvisoBoleta,
  claveAvisoCalificacion,
  claveAvisoMensaje,
  claveAvisoTarea,
  destinatarioAlumno,
  novedadDeCalificacion,
  VISTA_VACIA,
  type VistaEntrega,
} from '../dominio/avisos-academicos';
import { zonaEscolar } from '../dominio/zona-escolar';
import type { TipoAviso } from '../mensajeria/puerto';
import { NotificacionesService } from '../notificaciones.service';
import { visiblePorUnidad } from '../dominio/unidades';
import { inscritosEn } from '../inscripcion-seccion';

/** Qué cuenta cada productor: cuántos avisos entraron a la cola y cuántos ya estaban. */
export type ResultadoAviso = { encolados: number; duplicados: number };

const NADA: ResultadoAviso = { encolados: 0, duplicados: 0 };

/** Un hijo de un tutor, con el nombre que va en el aviso. */
type Hijo = { id: string; nombre: string };
/** Una fila de `RelacionTutorAlumno` ya resuelta. */
type Vinculo = { tutorId: string; alumnoId: string; nombre: string };
/** Un alumno con cuenta propia activa: el destinatario de los avisos en segunda persona. */
type CuentaDeAlumno = { alumnoId: string; nivel: string };

function suma(a: ResultadoAviso, b: ResultadoAviso): ResultadoAviso {
  return { encolados: a.encolados + b.encolados, duplicados: a.duplicados + b.duplicados };
}

/**
 * El único productor de avisos académicos: tarea nueva, calificación, boleta y
 * mensaje privado del maestro. Antes ninguno de estos cuatro tipos tenía quien
 * los escribiera y «Mis avisos» de la familia se quedaba vacío (A-01).
 *
 * ── Cómo se parece a los productores que ya existían ───────────────────────
 * Es la misma ruta que CONDUCTA o el digest: arma el texto (`dominio/
 * avisos-academicos.ts`), lo mete en la cola con `NotificacionesService.encolar`
 * y se acaba su trabajo. Nada de esto manda por WhatsApp ni por correo: el
 * despachador recoge la fila PENDIENTE, la cruza con la preferencia de la
 * familia (si pidió no recibir ese tipo, queda DESCARTADO con el motivo) y
 * decide el canal. Los canales por omisión de TAREA y CALIFICACION son solo el
 * portal; el de BOLETA, portal y correo.
 *
 * ── Quién recibe ───────────────────────────────────────────────────────────
 * Solo el tutor con un `RelacionTutorAlumno` hacia ese alumno, del mismo
 * plantel y con el alumno activo. Sin vínculo no hay aviso: el vínculo es lo
 * que dice que ese adulto puede enterarse de ese menor. No se filtra por
 * «tutor con cuenta»: igual que conducta, la fila se escribe para todos los
 * vinculados y quien entre después al portal la encuentra.
 *
 * ── Y el alumno (A-01, mitad del alumno) ───────────────────────────────────
 * Un alumno con **cuenta propia activa** recibe los mismos hechos en segunda persona («Tienes una tarea
 * nueva»), en su «Mis avisos»: la fila lleva `alumnoDestinoId` en vez de `tutorId` y no sale por ningún
 * canal externo. Sin cuenta, sin aviso. La llave de idempotencia usa `alumno-<id>` donde la familia usa
 * el tutor, así que ninguna de las dos choca con la otra. Es una pasada aparte con su propio `try`: que
 * falle no toca lo de la familia.
 *
 * ── Por qué nunca falla la acción del maestro ──────────────────────────────
 * Un aviso que no se pudo encolar no puede tumbar «Publicar notas» ni «Crear
 * tarea»: la nota ya quedó guardada y el maestro no puede arreglar una cola
 * caída. Cada método atrapa, deja una línea en el log y devuelve lo que sí
 * alcanzó a encolar. (Lo contrario de `IncidenciasService.avisar`, donde el
 * aviso ES la acción.)
 */
@Injectable()
export class AvisosAcademicosService {
  private readonly logger = new Logger(AvisosAcademicosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: NotificacionesService,
  ) {}

  // ── Tarea nueva ────────────────────────────────────────────────────────────

  /**
   * Un aviso por tutor del grupo del curso, no por alumno: la madre de dos
   * gemelos en el mismo grupo recibe una sola tarjeta que nombra a los dos.
   * Llave `tarea:<tareaId>:<tutorId>`: crear dos veces el aviso (reintento,
   * doble clic) deja una sola fila.
   */
  async tareaNueva(tareaId: string, ahora: Date = new Date()): Promise<ResultadoAviso> {
    try {
      const tarea = await this.prisma.tarea.findUnique({
        where: { id: tareaId },
        select: {
          id: true,
          cursoId: true,
          titulo: true,
          venceEn: true,
          abreEn: true,
          unidadId: true,
          unidad: { select: { publicaEn: true } },
          curso: {
            select: {
              tenantId: true,
              grupoId: true,
              nombre: true,
              materia: { select: { nombre: true } },
            },
          },
        },
      });
      if (!tarea) return NADA;
      // Una tarea que todavía no abre no se le enseña a la familia: tampoco se le avisa.
      if (tarea.abreEn && tarea.abreEn > ahora) return NADA;
      // Tanda 2: en una unidad sin publicar tampoco; se avisa al publicarse la unidad.
      if (!visiblePorUnidad(tarea, ahora)) return NADA;

      // Bloque 3: se avisa a los inscritos en el curso de la tarea, no a todo el grupo.
      const { tenantId } = tarea.curso;
      const cursoId = tarea.cursoId;
      const vinculos = await this.vinculos(tenantId, { cursoId });
      const curso = tarea.curso.materia?.nombre ?? tarea.curso.nombre;
      const zona = zonaEscolar();

      const alumnos = await this.paraCadaAlumno(tenantId, { cursoId }, async (cuenta) => {
        const { titulo, cuerpo } = avisoTareaNuevaAlumno({
          curso,
          tarea: tarea.titulo,
          venceEn: tarea.venceEn,
          zona,
        });
        return this.encolarAlumno({
          tenantId,
          alumnoDestinoId: cuenta.alumnoId,
          tipo: 'TAREA',
          titulo,
          cuerpo,
          alumnoId: cuenta.alumnoId,
          claveUnica: claveAvisoTarea(tarea.id, destinatarioAlumno(cuenta.alumnoId)),
        });
      });

      const familia = await this.paraCadaTutor(vinculos, async (tutorId, hijos) => {
        const { titulo, cuerpo } = avisoTareaNueva({
          alumnos: hijos.map((h) => h.nombre),
          curso,
          tarea: tarea.titulo,
          venceEn: tarea.venceEn,
          zona,
        });
        return this.encolar({
          tenantId,
          tutorId,
          tipo: 'TAREA',
          titulo,
          cuerpo,
          alumnoId: hijos[0]!.id,
          claveUnica: claveAvisoTarea(tarea.id, tutorId),
        });
      });
      return suma(familia, alumnos);
    } catch (err) {
      this.logger.warn(`No se pudo avisar la tarea ${tareaId}: ${String(err)}`);
      return NADA;
    }
  }

  // ── Cambio de fecha (Tanda 2) ──────────────────────────────────────────────

  /**
   * El maestro movió la fecha de entrega (arrastrando en el calendario del curso). Avisa a los alumnos con cuenta y
   * a las familias del grupo, igual que una tarea nueva. La llave lleva la fecha nueva: moverla dos veces a días
   * distintos avisa dos veces; repetir el mismo cambio, una.
   */
  async fechaCambiada(tareaId: string, ahora: Date = new Date()): Promise<ResultadoAviso> {
    try {
      const tarea = await this.prisma.tarea.findUnique({
        where: { id: tareaId },
        select: {
          id: true,
          cursoId: true,
          titulo: true,
          venceEn: true,
          abreEn: true,
          unidadId: true,
          unidad: { select: { publicaEn: true } },
          curso: { select: { tenantId: true, grupoId: true, nombre: true, materia: { select: { nombre: true } } } },
        },
      });
      if (!tarea || !tarea.venceEn) return NADA;
      if (tarea.abreEn && tarea.abreEn > ahora) return NADA;
      if (!visiblePorUnidad(tarea, ahora)) return NADA;
      const { tenantId } = tarea.curso;
      const cursoId = tarea.cursoId;
      const curso = tarea.curso.materia?.nombre ?? tarea.curso.nombre;
      const cuando = new Intl.DateTimeFormat('es-MX', {
        timeZone: zonaEscolar(),
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }).format(tarea.venceEn);
      const sello = tarea.venceEn.toISOString();
      const vinculos = await this.vinculos(tenantId, { cursoId });

      const alumnos = await this.paraCadaAlumno(tenantId, { cursoId }, async (cuenta) =>
        this.encolarAlumno({
          tenantId,
          alumnoDestinoId: cuenta.alumnoId,
          tipo: 'TAREA',
          titulo: `Cambió la fecha de «${tarea.titulo}»`,
          cuerpo: `${curso}: ahora se entrega el ${cuando}.`,
          alumnoId: cuenta.alumnoId,
          claveUnica: `tarea-fecha:${tarea.id}:${sello}:${destinatarioAlumno(cuenta.alumnoId)}`,
        }),
      );
      const familia = await this.paraCadaTutor(vinculos, async (tutorId, hijos) =>
        this.encolar({
          tenantId,
          tutorId,
          tipo: 'TAREA',
          titulo: `Cambió la fecha de una tarea de ${hijos.map((h) => h.nombre).join(' y ')}`,
          cuerpo: `${curso}: «${tarea.titulo}» ahora se entrega el ${cuando}.`,
          alumnoId: hijos[0]!.id,
          claveUnica: `tarea-fecha:${tarea.id}:${sello}:${tutorId}`,
        }),
      );
      return suma(familia, alumnos);
    } catch (err) {
      this.logger.warn(`No se pudo avisar el cambio de fecha de ${tareaId}: ${String(err)}`);
      return NADA;
    }
  }

  // ── Calificación ───────────────────────────────────────────────────────────

  /**
   * Lo que la familia ve hoy de una entrega. Se lee ANTES de calificar y se le
   * pasa a `calificaciones` para saber si lo que quedó es una novedad. Si no
   * se puede leer, se devuelve la vista vacía: lo peor que pasa es un aviso de
   * más, nunca uno de menos.
   */
  async vistaDeLaFamilia(tareaId: string, alumnoId: string): Promise<VistaEntrega> {
    try {
      const e = await this.prisma.entrega.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
        select: { calificacion: true, observacion: true },
      });
      return e ? { calificacion: e.calificacion, observacion: e.observacion } : VISTA_VACIA;
    } catch {
      return VISTA_VACIA;
    }
  }

  /**
   * Avisa que una calificación (o un comentario) ya es visible para la familia.
   *
   * Cada elemento de `cambios` trae lo que la familia veía antes. Se avisa
   * solo si lo de ahora es otra cosa: guardar dos veces la misma nota no
   * manda dos avisos, corregirla (80 → 90) sí manda uno más.
   *
   * La llave lleva la entrega y `calificadaEn`: volver a calificar mueve esa
   * fecha y abre una llave nueva; reintentar el productor con la misma
   * entrega (misma `calificadaEn`) cae en la llave de siempre y no duplica.
   * Una entrega exenta nunca avisa: no es una calificación.
   */
  async calificaciones(
    tenantId: string,
    tareaId: string,
    cambios: { alumnoId: string; antes: VistaEntrega }[],
  ): Promise<ResultadoAviso> {
    if (cambios.length === 0) return NADA;
    try {
      const alumnoIds = [...new Set(cambios.map((c) => c.alumnoId))];
      const antesDe = new Map(cambios.map((c) => [c.alumnoId, c.antes]));
      const entregas = await this.prisma.entrega.findMany({
        where: { tareaId, alumnoId: { in: alumnoIds }, tarea: { curso: { tenantId } } },
        select: {
          id: true,
          alumnoId: true,
          calificacion: true,
          observacion: true,
          calificadaEn: true,
          exenta: true,
          tarea: {
            select: {
              titulo: true,
              curso: { select: { nombre: true, materia: { select: { nombre: true } } } },
            },
          },
        },
      });
      if (entregas.length === 0) return NADA;

      const vinculos = await this.vinculos(tenantId, { alumnoIds });
      const total = { ...NADA };
      for (const e of entregas) {
        if (e.exenta || !e.calificadaEn) continue;
        const novedad = novedadDeCalificacion(antesDe.get(e.alumnoId) ?? VISTA_VACIA, {
          calificacion: e.calificacion,
          observacion: e.observacion,
        });
        if (!novedad) continue;

        const curso = e.tarea.curso.materia?.nombre ?? e.tarea.curso.nombre;
        const delAlumno = vinculos.filter((v) => v.alumnoId === e.alumnoId);
        const propio = await this.paraCadaAlumno(tenantId, { alumnoIds: [e.alumnoId] }, async (cuenta) => {
          const { titulo, cuerpo } = avisoCalificacionAlumno({ novedad, curso, tarea: e.tarea.titulo });
          return this.encolarAlumno({
            tenantId,
            alumnoDestinoId: cuenta.alumnoId,
            tipo: 'CALIFICACION',
            titulo,
            cuerpo,
            alumnoId: cuenta.alumnoId,
            claveUnica: claveAvisoCalificacion(e.id, e.calificadaEn!, destinatarioAlumno(cuenta.alumnoId)),
          });
        });
        total.encolados += propio.encolados;
        total.duplicados += propio.duplicados;
        const r = await this.paraCadaTutor(delAlumno, async (tutorId, hijos) => {
          const { titulo, cuerpo } = avisoCalificacion({
            novedad,
            alumno: hijos[0]!.nombre,
            curso,
            tarea: e.tarea.titulo,
          });
          return this.encolar({
            tenantId,
            tutorId,
            tipo: 'CALIFICACION',
            titulo,
            cuerpo,
            alumnoId: e.alumnoId,
            claveUnica: claveAvisoCalificacion(e.id, e.calificadaEn!, tutorId),
          });
        });
        total.encolados += r.encolados;
        total.duplicados += r.duplicados;
      }
      return total;
    } catch (err) {
      this.logger.warn(`No se pudo avisar la calificación de la tarea ${tareaId}: ${String(err)}`);
      return NADA;
    }
  }

  /**
   * «Publicar notas»: lo que estaba en borrador pasa a ser visible de golpe.
   * La familia no veía nada de esas entregas, así que todas son novedad.
   */
  calificacionesPublicadas(tenantId: string, tareaId: string, alumnoIds: string[]) {
    return this.calificaciones(
      tenantId,
      tareaId,
      alumnoIds.map((alumnoId) => ({ alumnoId, antes: VISTA_VACIA })),
    );
  }

  // ── Boleta ─────────────────────────────────────────────────────────────────

  /**
   * Un aviso por tutor y boleta publicada. Llave `boleta:<boletaId>:<tutorId>`:
   * republicar el periodo (que rehace el snapshot) no vuelve a avisar.
   */
  async boletasPublicadas(
    tenantId: string,
    boletas: { id: string; alumnoId: string; periodo: string }[],
  ): Promise<ResultadoAviso> {
    if (boletas.length === 0) return NADA;
    try {
      const vinculos = await this.vinculos(tenantId, {
        alumnoIds: [...new Set(boletas.map((b) => b.alumnoId))],
      });
      const total = { ...NADA };
      for (const b of boletas) {
        const delAlumno = vinculos.filter((v) => v.alumnoId === b.alumnoId);
        // Solo a quien de verdad puede abrirla (`alumnoVeSuBoleta`: hoy, todo nivel desde el 05-12-2026): avisar de algo que no ve sería mentirle.
        const propio = await this.paraCadaAlumno(
          tenantId,
          { alumnoIds: [b.alumnoId] },
          async (cuenta) => {
            if (!alumnoVeSuBoleta(cuenta.nivel)) return 'omitido';
            const { titulo, cuerpo } = avisoBoletaAlumno({ periodo: b.periodo });
            return this.encolarAlumno({
              tenantId,
              alumnoDestinoId: cuenta.alumnoId,
              tipo: 'BOLETA',
              titulo,
              cuerpo,
              alumnoId: cuenta.alumnoId,
              claveUnica: claveAvisoBoleta(b.id, destinatarioAlumno(cuenta.alumnoId)),
            });
          },
        );
        total.encolados += propio.encolados;
        total.duplicados += propio.duplicados;
        const r = await this.paraCadaTutor(delAlumno, async (tutorId, hijos) => {
          const { titulo, cuerpo } = avisoBoleta({ alumno: hijos[0]!.nombre, periodo: b.periodo });
          return this.encolar({
            tenantId,
            tutorId,
            tipo: 'BOLETA',
            titulo,
            cuerpo,
            alumnoId: b.alumnoId,
            claveUnica: claveAvisoBoleta(b.id, tutorId),
          });
        });
        total.encolados += r.encolados;
        total.duplicados += r.duplicados;
      }
      return total;
    } catch (err) {
      this.logger.warn(`No se pudo avisar la publicación de boletas: ${String(err)}`);
      return NADA;
    }
  }

  // ── Mensaje privado del maestro ────────────────────────────────────────────

  /**
   * El maestro le escribió a la familia sobre una tarea. Se usa el tipo TAREA
   * (y no REUNION, que es una cita, ni uno nuevo, que pediría migración):
   * el mensaje cuelga de una tarea y es de lo académico de ese alumno. Si la
   * familia apagó los avisos de TAREA, tampoco recibe estos; es la preferencia
   * más cercana que existe hoy.
   *
   * El aviso no lleva el texto del mensaje: es una conversación privada entre
   * el maestro y la familia y puede salir por correo. Llave por mensaje.
   */
  async mensajeDelMaestro(
    tenantId: string,
    p: { comentarioId: string; tareaId: string; alumnoId: string; autor?: string | null },
  ): Promise<ResultadoAviso> {
    try {
      const tarea = await this.prisma.tarea.findFirst({
        where: { id: p.tareaId, curso: { tenantId } },
        select: { titulo: true },
      });
      if (!tarea) return NADA;
      const vinculos = await this.vinculos(tenantId, { alumnoIds: [p.alumnoId] });
      const alumno = await this.paraCadaAlumno(tenantId, { alumnoIds: [p.alumnoId] }, async (cuenta) => {
        const { titulo, cuerpo } = avisoMensajeDelMaestroAlumno({ tarea: tarea.titulo, autor: p.autor ?? null });
        return this.encolarAlumno({
          tenantId,
          alumnoDestinoId: cuenta.alumnoId,
          tipo: 'TAREA',
          titulo,
          cuerpo,
          alumnoId: cuenta.alumnoId,
          claveUnica: claveAvisoMensaje(p.comentarioId, destinatarioAlumno(cuenta.alumnoId)),
        });
      });
      const familia = await this.paraCadaTutor(vinculos, async (tutorId, hijos) => {
        const { titulo, cuerpo } = avisoMensajeDelMaestro({
          alumno: hijos[0]!.nombre,
          tarea: tarea.titulo,
          autor: p.autor ?? null,
        });
        return this.encolar({
          tenantId,
          tutorId,
          tipo: 'TAREA',
          titulo,
          cuerpo,
          alumnoId: p.alumnoId,
          claveUnica: claveAvisoMensaje(p.comentarioId, tutorId),
        });
      });
      return suma(familia, alumno);
    } catch (err) {
      this.logger.warn(`No se pudo avisar el mensaje ${p.comentarioId}: ${String(err)}`);
      return NADA;
    }
  }

  // ── Internos ───────────────────────────────────────────────────────────────

  /**
   * Los vínculos tutor↔alumno de un plantel: es lo único que decide a quién se
   * le avisa. Una sola consulta por productor, no una por alumno.
   */
  private async vinculos(
    tenantId: string,
    filtro: { alumnoIds: string[] } | { cursoId: string },
  ): Promise<Vinculo[]> {
    const alumno =
      'alumnoIds' in filtro
        ? { tenantId, activo: true, id: { in: filtro.alumnoIds } }
        : { tenantId, activo: true, ...inscritosEn(filtro.cursoId) };
    const filas = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutor: { tenantId }, alumno },
      select: {
        tutorId: true,
        alumnoId: true,
        alumno: { select: { persona: { select: { nombre: true } } } },
      },
    });
    return filas.map((f) => ({
      tutorId: f.tutorId,
      alumnoId: f.alumnoId,
      nombre: f.alumno.persona.nombre,
    }));
  }

  /** Agrupa por tutor y llama a `producir` una vez por cada uno. Un fallo no frena a los demás. */
  private async paraCadaTutor(
    vinculos: Vinculo[],
    producir: (tutorId: string, hijos: Hijo[]) => Promise<'encolado' | 'duplicado' | 'fallo'>,
  ): Promise<ResultadoAviso> {
    const porTutor = new Map<string, Hijo[]>();
    for (const v of vinculos) {
      const hijos = porTutor.get(v.tutorId) ?? [];
      if (!hijos.some((h) => h.id === v.alumnoId)) hijos.push({ id: v.alumnoId, nombre: v.nombre });
      porTutor.set(v.tutorId, hijos);
    }
    const r = { ...NADA };
    for (const [tutorId, hijos] of porTutor) {
      const desenlace = await producir(tutorId, hijos);
      if (desenlace === 'encolado') r.encolados += 1;
      else if (desenlace === 'duplicado') r.duplicados += 1;
    }
    return r;
  }

  /**
   * Los alumnos con cuenta propia **activa** (`Usuario` ALUMNO) de un grupo o de una lista, y llama a
   * `producir` por cada uno. Sin cuenta o con la cuenta apagada no hay aviso: no hay dónde leerlo. Atrapa
   * sus propios errores (también el de leer las cuentas) para no tocar lo de la familia.
   */
  private async paraCadaAlumno(
    tenantId: string,
    filtro: { alumnoIds: string[] } | { cursoId: string },
    producir: (cuenta: CuentaDeAlumno) => Promise<'encolado' | 'duplicado' | 'fallo' | 'omitido'>,
  ): Promise<ResultadoAviso> {
    const r = { ...NADA };
    try {
      const filas = await this.prisma.alumno.findMany({
        where: {
          tenantId,
          activo: true,
          usuario: { is: { rol: 'ALUMNO', activo: true } },
          ...('alumnoIds' in filtro ? { id: { in: filtro.alumnoIds } } : inscritosEn(filtro.cursoId)),
        },
        select: { id: true, nivel: true },
      });
      for (const f of filas) {
        const desenlace = await producir({ alumnoId: f.id, nivel: f.nivel });
        if (desenlace === 'encolado') r.encolados += 1;
        else if (desenlace === 'duplicado') r.duplicados += 1;
      }
    } catch (err) {
      this.logger.warn(`No se pudo avisar a las cuentas de alumno: ${String(err)}`);
    }
    return r;
  }

  private async encolarAlumno(p: {
    tenantId: string;
    alumnoDestinoId: string;
    tipo: TipoAviso;
    titulo: string;
    cuerpo: string;
    alumnoId: string;
    claveUnica: string;
  }): Promise<'encolado' | 'duplicado' | 'fallo'> {
    try {
      const { duplicado } = await this.avisos.encolar(p);
      return duplicado ? 'duplicado' : 'encolado';
    } catch (err) {
      this.logger.warn(`No se pudo encolar ${p.tipo} al alumno ${p.alumnoDestinoId}: ${String(err)}`);
      return 'fallo';
    }
  }

  private async encolar(p: {
    tenantId: string;
    tutorId: string;
    tipo: TipoAviso;
    titulo: string;
    cuerpo: string;
    alumnoId: string;
    claveUnica: string;
  }): Promise<'encolado' | 'duplicado' | 'fallo'> {
    try {
      const { duplicado } = await this.avisos.encolar(p);
      return duplicado ? 'duplicado' : 'encolado';
    } catch (err) {
      this.logger.warn(`No se pudo encolar ${p.tipo} al tutor ${p.tutorId}: ${String(err)}`);
      return 'fallo';
    }
  }
}
