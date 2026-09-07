import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { puntosMaximosRubrica, tutorPuedeEntregar } from './dominio/lms';
import { redondearCalificacion, validarCalificacion } from './dominio/boleta';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';

/**
 * Recorte del aula. Ausente = dirección/administración, que sí ve el plantel
 * entero.
 *
 * Dos recortes distintos usan la misma forma:
 *
 * - **TUTOR**: solo `grupoIds`, los grupos de sus hijos.
 * - **DOCENTE**: además `cursoIds` (S3-ACADEMICO), los cursos que da HOY según
 *   `DocenteCurso`. Se recorta por curso y no solo por grupo porque un maestro
 *   de secundaria da una materia de un grupo, no el grupo entero: con el
 *   recorte por grupo vería también las tareas y los materiales de los otros
 *   siete maestros de ese salón.
 */
export interface AlcanceAula {
  grupoIds: string[];
  /** Si viene, manda sobre `grupoIds` para todo lo que sea un curso. */
  cursoIds?: string[];
}

@Injectable()
export class LmsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Grupos donde están los hijos del tutor. Mismo criterio que ya aplican
   * asistencia, boletas y cargos vía RelacionTutorAlumno; el aula era la
   * única puerta que seguía abierta al plantel completo.
   */
  async gruposDelTutor(tenantId: string, tutorId: string): Promise<string[]> {
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, tutores: { some: { tutorId } } },
      select: { grupoId: true },
    });
    const ids = alumnos
      .map((a) => a.grupoId)
      .filter((g): g is string => typeof g === 'string' && g.length > 0);
    return [...new Set(ids)];
  }

  grupos(tenantId: string, alcance?: AlcanceAula) {
    return this.prisma.grupoEscolar.findMany({
      where: { tenantId, ...(alcance ? { id: { in: alcance.grupoIds } } : {}) },
      include: { ciclo: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /**
   * S3-ACADEMICO — el recorte por curso (docente) gana sobre el recorte por
   * grupo (tutor); nunca vienen los dos a la vez.
   */
  private recorteDeCursos(alcance?: AlcanceAula) {
    if (!alcance) return {};
    if (alcance.cursoIds) return { id: { in: alcance.cursoIds } };
    return { grupoId: { in: alcance.grupoIds } };
  }

  cursos(tenantId: string, alcance?: AlcanceAula) {
    return this.prisma.curso.findMany({
      where: { tenantId, ...this.recorteDeCursos(alcance) },
      include: {
        grupo: true,
        tareas: { include: { _count: { select: { entregas: true, comentarios: true } } } },
        materiales: true,
        _count: { select: { materiales: true, tareas: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async curso(tenantId: string, cursoId: string, alcance?: AlcanceAula) {
    // El recorte del docente también viaja en `id`, así que no se puede
    // esparcir junto al `id: cursoId` — el segundo pisaría al primero y un
    // docente pidiendo un curso ajeno recibiría uno suyo en su lugar.
    const recorte = this.recorteDeCursos(alcance);
    const curso = await this.prisma.curso.findFirst({
      where: {
        id: cursoId,
        tenantId,
        ...('id' in recorte ? { AND: [{ id: recorte.id }] } : recorte),
      },
      include: {
        grupo: true,
        materia: true, // S3-ACADEMICO
        docentes: {
          include: { usuario: { select: { id: true, nombre: true, email: true } } },
          orderBy: { desde: 'asc' },
        },
        materiales: { orderBy: { creadoEn: 'desc' } },
        tareas: {
          include: {
            comentarios: { orderBy: { creadoEn: 'asc' } },
            entregas: true,
            rubrica: { include: { criterios: true } },
          },
          orderBy: { titulo: 'asc' },
        },
        rubricas: { include: { criterios: true } },
      },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    return curso;
  }

  /**
   * S3-ACADEMICO — `docenteUsuarioId` se sigue escribiendo por compatibilidad,
   * pero quien manda para el acceso es `DocenteCurso`: si viene un docente, se
   * crea también su asignación TITULAR vigente. Si no, el curso nacería sin
   * nadie que lo pueda ver.
   */
  async crearCurso(
    tenantId: string,
    grupoId: string,
    nombre: string,
    docenteUsuarioId?: string,
    materiaId?: string,
  ) {
    // T1-CALIFICAR — un curso sin fila en `DocenteCurso` es un curso que no ve
    // NADIE: `alcanceDe()` recorta al docente por esa tabla y no hay respaldo
    // al campo viejo. Antes esto se creaba en dos escrituras sueltas: si la
    // segunda fallaba —un `docenteUsuarioId` que ya no existe, por ejemplo— el
    // curso quedaba creado y mudo, y nada lo decía. Ahora o entran las dos o
    // no entra ninguna, y el aviso viaja en la respuesta.
    if (docenteUsuarioId) {
      const docente = await this.prisma.usuario.findFirst({
        where: { id: docenteUsuarioId, tenantId },
        select: { id: true },
      });
      if (!docente) {
        throw new BadRequestException({
          error: 'DOCENTE_INEXISTENTE',
          message: 'Ese docente no existe en este colegio, así que el curso no se creó.',
        });
      }
    }

    const curso = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.curso.create({
        data: { tenantId, grupoId, nombre, docenteUsuarioId, materiaId },
      });
      if (docenteUsuarioId) {
        await tx.docenteCurso.create({
          data: {
            tenantId,
            cursoId: creado.id,
            usuarioId: docenteUsuarioId,
            papel: 'TITULAR',
            desde: new Date(),
          },
        });
      }
      return creado;
    });

    return {
      ...curso,
      /** El agujero, dicho en voz alta en vez de callado. */
      sinDocente: !docenteUsuarioId,
      avisoDocente: docenteUsuarioId
        ? null
        : 'El curso se creó sin docente asignado: hasta que se le asigne uno, no aparece en el aula de ningún maestro. Se arregla en POST /cursos/:cursoId/docentes.',
    };
  }

  crearTarea(
    cursoId: string,
    titulo: string,
    descripcion: string,
    venceEn?: Date,
    rubricaId?: string,
  ) {
    return this.prisma.tarea.create({
      data: { cursoId, titulo, descripcion, venceEn, rubricaId },
    });
  }

  /** Solo URL — no subimos binarios de menores. */
  agregarMaterial(cursoId: string, titulo: string, url: string, tareaId?: string) {
    return this.prisma.materialCurso.create({
      data: { cursoId, titulo, url, tareaId },
    });
  }

  comentarios(tareaId: string) {
    return this.prisma.comentarioTarea.findMany({
      where: { tareaId },
      include: {
        autorUsuario: { select: { id: true, nombre: true, email: true, rol: true } },
        autorTutor: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { creadoEn: 'asc' },
    });
  }

  comentar(
    tareaId: string,
    cuerpo: string,
    autor: { autorUsuarioId?: string; autorTutorId?: string },
  ) {
    return this.prisma.comentarioTarea.create({
      data: {
        tareaId,
        cuerpo,
        autorUsuarioId: autor.autorUsuarioId,
        autorTutorId: autor.autorTutorId,
      },
      include: {
        autorUsuario: { select: { id: true, nombre: true, email: true, rol: true } },
        autorTutor: { select: { id: true, nombre: true, email: true } },
      },
    });
  }

  /**
   * S3-ACADEMICO — con `alcance.cursoIds` (docente) la lista se recorta a sus
   * cursos más las rúbricas sueltas, que son plantillas del plantel y no
   * llevan datos de ningún grupo.
   */
  rubricas(tenantId: string, cursoId?: string, alcance?: AlcanceAula) {
    return this.prisma.rubrica.findMany({
      where: {
        tenantId,
        ...(cursoId
          ? { cursoId }
          : alcance?.cursoIds
            ? { OR: [{ cursoId: null }, { cursoId: { in: alcance.cursoIds } }] }
            : {}),
      },
      include: { criterios: true },
      orderBy: { nombre: 'asc' },
    });
  }

  crearRubrica(tenantId: string, nombre: string, cursoId?: string) {
    return this.prisma.rubrica.create({
      data: { tenantId, nombre, cursoId },
      include: { criterios: true },
    });
  }

  async agregarCriterio(rubricaId: string, nombre: string, maxPuntos: number) {
    const criterio = await this.prisma.criterioRubrica.create({
      data: { rubricaId, nombre, maxPuntos },
    });
    const rubrica = await this.prisma.rubrica.findUnique({
      where: { id: rubricaId },
      include: { criterios: true },
    });
    return {
      criterio,
      puntosMaximos: puntosMaximosRubrica(rubrica?.criterios ?? []),
    };
  }

  async puntosMaximos(rubricaId: string) {
    const rubrica = await this.prisma.rubrica.findUnique({
      where: { id: rubricaId },
      include: { criterios: true },
    });
    if (!rubrica) throw new NotFoundException('Rúbrica no encontrada');
    return { rubricaId, puntosMaximos: puntosMaximosRubrica(rubrica.criterios) };
  }

  eventosCalendario(
    tenantId: string,
    desde?: Date,
    hasta?: Date,
    alcance?: AlcanceAula,
  ) {
    return this.prisma.eventoCalendario.findMany({
      where: {
        tenantId,
        ...(desde || hasta
          ? {
              inicia: {
                ...(desde ? { gte: desde } : {}),
                ...(hasta ? { lte: hasta } : {}),
              },
            }
          : {}),
        // Un evento sin curso es del plantel (junta general, suspensión) y
        // el tutor sí debe verlo. Los de un curso, solo si es de su hijo.
        // S3-ACADEMICO: y para un docente, solo los de los cursos que da hoy.
        ...(alcance
          ? {
              OR: [
                { cursoId: null },
                alcance.cursoIds
                  ? { cursoId: { in: alcance.cursoIds } }
                  : { curso: { grupoId: { in: alcance.grupoIds } } },
              ],
            }
          : {}),
      },
      include: { curso: { select: { id: true, nombre: true } } },
      orderBy: { inicia: 'asc' },
    });
  }

  crearEvento(
    tenantId: string,
    titulo: string,
    inicia: Date,
    termina: Date,
    cursoId?: string,
  ) {
    return this.prisma.eventoCalendario.create({
      data: { tenantId, titulo, inicia, termina, cursoId },
    });
  }

  /**
   * Entrega de tarea. Si el actor es TUTOR, alumnoId debe estar en RelacionTutorAlumno.
   */
  async entregar(
    tareaId: string,
    alumnoId: string,
    actor: { usuarioId: string; rol: string },
  ) {
    if (actor.rol === 'TUTOR') {
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: actor.usuarioId },
        select: { tutorId: true },
      });
      const relacion = usuario?.tutorId
        ? await this.prisma.relacionTutorAlumno.findUnique({
            where: {
              tutorId_alumnoId: { tutorId: usuario.tutorId, alumnoId },
            },
          })
        : null;
      const veredicto = tutorPuedeEntregar({
        rol: actor.rol,
        tutorId: usuario?.tutorId,
        relacionExiste: Boolean(relacion),
      });
      if (!veredicto.ok) {
        throw new ForbiddenException({
          error: veredicto.codigo,
          message:
            veredicto.codigo === 'ALUMNO_NO_VINCULADO'
              ? 'No puedes entregar por un alumno que no está vinculado a tu expediente'
              : 'Tu usuario tutor no tiene expediente de familia',
        });
      }
    }

    // T1-CALIFICAR — `registradaPorId` llevaba desde la migración
    // `20260907120000` sin nadie que lo escribiera. No es lo mismo que el
    // trabajo lo registre la madre desde el portal que el maestro desde el
    // aula, y sin esta columna la diferencia solo se reconstruía yendo a
    // `Bitacora`. Se escribe también al reentregar, porque `enviadaEn` se
    // refresca: quien vuelve a pulsar «entregado» es quien queda anotado.
    return this.prisma.entrega.upsert({
      where: { tareaId_alumnoId: { tareaId, alumnoId } },
      update: { enviadaEn: new Date(), registradaPorId: actor.usuarioId },
      create: { tareaId, alumnoId, registradaPorId: actor.usuarioId },
    });
  }

  // ══════════════════════════════════════════════════════════════════════
  // T1-CALIFICAR — calificar es una acción, no un dato de fondo
  //
  // `Entrega.calificacion` existía desde el principio y no había un solo
  // endpoint que la escribiera: la ponía el sembrado y nadie podía cambiarla.
  // Lo que sigue son las dos piezas que faltaban —ver la lista y escribir la
  // nota— y las dos reglas que las gobiernan:
  //
  // 1. **La lista es la matrícula, no las entregas.** Un contador de entregas
  //    no contesta la pregunta del maestro, que es «¿quién NO me entregó?».
  //    Por eso se cruza el grupo del curso con las entregas en una pasada
  //    (tres consultas fijas, como `digest-semanal.service.ts`), no una
  //    consulta por alumno.
  //
  // 2. **La retroalimentación no es el comentario de la tarea.** El comentario
  //    (`ComentarioTarea`) es público por diseño: lo leen el docente y todas
  //    las familias del grupo. `Entrega.observacion` es de ese alumno y de su
  //    familia, y de nadie más. Son dos campos distintos en dos tablas
  //    distintas a propósito y no deben acabar en la misma caja de texto.
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Cuánto cabe en una retroalimentación. No es una restricción técnica: es
   * que lo lee un niño de diez años y su madre en un teléfono. Lo que no cabe
   * en dos párrafos se dice en persona.
   */
  static readonly MAX_OBSERVACION = 1000;

  /**
   * La matrícula del grupo cruzada con lo que entregó cada quien.
   *
   * Tres consultas y ni una más: la tarea, sus entregas, y los alumnos —los
   * del grupo MÁS los que entregaron sin estar ya en él, que existen: un
   * alumno que cambió de grupo en marzo dejó su entrega de febrero y borrarlo
   * de la lista sería perderle la nota—.
   */
  async entregasDeTarea(tenantId: string, tareaId: string) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: {
        id: true,
        titulo: true,
        venceEn: true,
        curso: {
          select: {
            id: true,
            nombre: true,
            grupoId: true,
            grupo: { select: { id: true, nombre: true } },
          },
        },
        rubrica: { include: { criterios: { orderBy: { nombre: 'asc' } } } },
      },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');

    const entregas = await this.prisma.entrega.findMany({
      where: { tareaId },
      select: {
        id: true,
        alumnoId: true,
        enviadaEn: true,
        calificacion: true,
        observacion: true,
        calificadaEn: true,
        calificadaPor: { select: { id: true, nombre: true, email: true } },
        registradaPor: { select: { id: true, nombre: true, email: true, rol: true } },
      },
    });

    const alumnos = await this.prisma.alumno.findMany({
      where: {
        tenantId,
        OR: [
          { grupoId: tarea.curso.grupoId, activo: true },
          ...(entregas.length > 0 ? [{ id: { in: entregas.map((e) => e.alumnoId) } }] : []),
        ],
      },
      select: {
        id: true,
        activo: true,
        grupoId: true,
        persona: { select: { nombre: true } },
      },
    });

    const porAlumno = new Map(entregas.map((e) => [e.alumnoId, e]));

    const filas = alumnos
      .map((a) => {
        const entrega = porAlumno.get(a.id) ?? null;
        return {
          alumnoId: a.id,
          nombre: a.persona.nombre,
          /** Falso = entregó y ya no está en el grupo (cambio de grupo o baja). */
          enElGrupo: a.grupoId === tarea.curso.grupoId && a.activo,
          entregaId: entrega?.id ?? null,
          entrego: entrega !== null,
          enviadaEn: entrega?.enviadaEn ?? null,
          /** Entregó después de la hora. `null` si la tarea no vence. */
          fueraDePlazo:
            entrega && tarea.venceEn
              ? entrega.enviadaEn.getTime() > tarea.venceEn.getTime()
              : null,
          calificacion: entrega?.calificacion ?? null,
          observacion: entrega?.observacion ?? null,
          calificadaEn: entrega?.calificadaEn ?? null,
          calificadaPor: entrega?.calificadaPor ?? null,
          registradaPor: entrega?.registradaPor ?? null,
        };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

    const conNota = filas.filter((f) => f.calificacion !== null);
    const suma = conNota.reduce((s, f) => s + (f.calificacion as number), 0);

    return {
      tareaId: tarea.id,
      titulo: tarea.titulo,
      venceEn: tarea.venceEn,
      curso: tarea.curso,
      rubrica: tarea.rubrica,
      resumen: {
        /** Los que están hoy en el grupo. Los de fuera se listan pero no se cuentan aquí. */
        matriculados: filas.filter((f) => f.enElGrupo).length,
        entregadas: filas.filter((f) => f.entrego).length,
        sinEntregar: filas.filter((f) => f.enElGrupo && !f.entrego).length,
        calificadas: conNota.length,
        /** Entregó y sigue sin nota: es la cola de trabajo del maestro. */
        porCalificar: filas.filter((f) => f.entrego && f.calificacion === null).length,
        fueraDePlazo: filas.filter((f) => f.fueraDePlazo === true).length,
        promedio: conNota.length > 0 ? redondearCalificacion(suma / conNota.length) : null,
      },
      filas,
    };
  }

  /**
   * Poner la nota y escribir la retroalimentación de UNA entrega.
   *
   * Quién puede lo decide el controlador con `puedeConCurso()`; aquí se
   * comprueba que la entrega sea de esta tarea —si no, un `entregaId` de otro
   * curso pasaría el permiso del curso propio y escribiría en el ajeno— y se
   * escribe la autoría.
   *
   * `calificadaEn` y `calificadaPorId` no son adorno: una nota que no se puede
   * auditar es una nota que no se puede defender ante un padre. Y si la nota
   * se borra y no queda retroalimentación, la autoría se borra con ella: dejar
   * un «revisada el martes» sobre una entrega sin nota es una mentira en la
   * única columna que contesta «¿ya me la revisaron?».
   */
  async calificarEntrega(
    tenantId: string,
    tareaId: string,
    entregaId: string,
    quien: { id: string },
    datos: { calificacion?: number | null; observacion?: string | null },
  ) {
    const entrega = await this.prisma.entrega.findFirst({
      where: { id: entregaId, tareaId, tarea: { curso: { tenantId } } },
      select: { id: true, calificacion: true, observacion: true },
    });
    if (!entrega) {
      throw new NotFoundException('Esa entrega no es de esta tarea');
    }

    const tocaNota = datos.calificacion !== undefined;
    const tocaTexto = datos.observacion !== undefined;
    if (!tocaNota && !tocaTexto) {
      throw new BadRequestException({
        error: 'NADA_QUE_GUARDAR',
        message: 'Manda una calificación, una retroalimentación, o las dos.',
      });
    }

    let calificacion = entrega.calificacion;
    if (tocaNota) {
      if (datos.calificacion === null) {
        calificacion = null;
      } else {
        const lectura = validarCalificacion(datos.calificacion);
        if (!lectura.ok) {
          throw new BadRequestException({ error: lectura.codigo, message: lectura.mensaje });
        }
        calificacion = lectura.valor;
      }
    }

    let observacion = entrega.observacion;
    if (tocaTexto) {
      observacion = this.limpiarObservacion(datos.observacion);
    }

    // Si no queda ni nota ni texto, la entrega vuelve a estar sin revisar.
    const revisada = calificacion !== null || observacion !== null;

    return this.prisma.entrega.update({
      where: { id: entregaId },
      data: {
        calificacion,
        observacion,
        calificadaEn: revisada ? new Date() : null,
        calificadaPorId: revisada ? quien.id : null,
      },
      include: {
        alumno: { select: { id: true, persona: { select: { nombre: true } } } },
        calificadaPor: { select: { id: true, nombre: true, email: true } },
      },
    });
  }

  /**
   * La retroalimentación es texto libre que acaba delante de un menor y de su
   * familia, así que pasa por el mismo saneado que un aviso
   * (`mensajeria/sanear-cuerpo.ts`): una CURP o una plantilla facial pegadas
   * sin querer salen redactadas y no se quedan guardadas en claro.
   */
  private limpiarObservacion(texto: string | null | undefined): string | null {
    if (texto === null || texto === undefined) return null;
    const limpio = sanearCuerpoNotificacion(texto).trim();
    if (limpio === '') return null;
    if (limpio.length > LmsService.MAX_OBSERVACION) {
      throw new BadRequestException({
        error: 'OBSERVACION_DEMASIADO_LARGA',
        message: `La retroalimentación no puede pasar de ${LmsService.MAX_OBSERVACION} caracteres; llevas ${limpio.length}.`,
      });
    }
    return limpio;
  }

  /**
   * Colgar (o descolgar) una rúbrica de una tarea que ya existe.
   *
   * `crearTarea` acepta `rubricaId` desde siempre, pero la rúbrica casi nunca
   * está escrita cuando se publica la tarea: se escribe después, mirando los
   * trabajos. Sin esto, las cuatro rutas de rúbricas seguían sin poder llegar
   * a ninguna tarea.
   *
   * Solo valen las del propio curso y las sueltas, que son plantillas del
   * plantel; una rúbrica del curso de al lado no.
   */
  async fijarRubricaDeTarea(tenantId: string, tareaId: string, rubricaId: string | null) {
    const tarea = await this.prisma.tarea.findFirst({
      where: { id: tareaId, curso: { tenantId } },
      select: { id: true, cursoId: true },
    });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');

    if (rubricaId) {
      const rubrica = await this.prisma.rubrica.findFirst({
        where: { id: rubricaId, tenantId, OR: [{ cursoId: null }, { cursoId: tarea.cursoId }] },
        select: { id: true },
      });
      if (!rubrica) {
        throw new BadRequestException({
          error: 'RUBRICA_DE_OTRO_CURSO',
          message: 'Esa rúbrica no es de esta materia ni una plantilla del plantel.',
        });
      }
    }

    return this.prisma.tarea.update({
      where: { id: tareaId },
      data: { rubricaId },
      include: { rubrica: { include: { criterios: true } } },
    });
  }
}
