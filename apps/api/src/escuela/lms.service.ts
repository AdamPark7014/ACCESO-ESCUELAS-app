import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { puntosMaximosRubrica, tutorPuedeEntregar } from './dominio/lms';
import { puedeEnviarIntento } from './dominio/intento';
import { redondearCalificacion, validarCalificacion } from './dominio/boleta';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';
import { dondeUnidadPublicada } from './dominio/unidades';
import { inscribirGrupoEnCurso, inscritosEn } from './inscripcion-seccion';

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
/**
 * Lo que sale de un material: nunca la llave del almacén ni la huella. Un
 * archivo se baja por `GET materiales/:id/archivo`, que vuelve a revisar quién pide.
 */
const MATERIAL_VISIBLE = {
  id: true,
  cursoId: true,
  tareaId: true,
  titulo: true,
  url: true,
  nombreArchivo: true,
  tipoArchivo: true,
  bytes: true,
  creadoEn: true,
} as const;

export interface AlcanceAula {
  grupoIds: string[];
  /** Si viene, manda sobre `grupoIds` para todo lo que sea un curso. */
  cursoIds?: string[];
  /**
   * CUENTAS-F1 — tutor y alumno: de quién puede ver entregas (nota y
   * retroalimentación). Sin esto el detalle del curso devolvía las entregas
   * de todo el grupo a cualquier padre del salón.
   */
  alumnoIds?: string[];
  /**
   * Docente: los cursos que da (puede ver notas y retroalimentación). Los que
   * solo ve por un papel con alcance (coordinador, titular) llegan sin
   * entregas: la nota de cada alumno se consulta en boletas, y la observación
   * es privada entre el alumno y quien da la materia (auditoría 02-12-2026).
   */
  cursoIdsCalificables?: string[];
}

export const TIPOS_DIA_NO_LABORABLE = [
  'FESTIVO_OFICIAL',
  'VACACIONES',
  'CONSEJO_TECNICO',
  'SUSPENSION',
  'ASUETO_DEL_PLANTEL',
] as const;

const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;

/** Un evento cabe en una pantalla de teléfono y no dura más de dos meses. */
const MAX_TITULO_EVENTO = 140;
const MAX_DURACION_EVENTO_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * Lo mínimo para que un evento se pueda pintar: título, fechas válidas y un
 * fin posterior al inicio. Antes el API guardaba lo que llegara y la pantalla
 * era la única que lo revisaba; un `termina` anterior a `inicia` acababa
 * pintado como evento de un día en la casilla equivocada.
 */
export function validarEvento(titulo: string, inicia: Date, termina: Date): string {
  const limpio = (titulo ?? '').trim();
  if (!limpio) throw new BadRequestException('El evento necesita un título.');
  if (limpio.length > MAX_TITULO_EVENTO) {
    throw new BadRequestException(`El título no puede pasar de ${MAX_TITULO_EVENTO} caracteres.`);
  }
  if (Number.isNaN(inicia?.getTime()) || Number.isNaN(termina?.getTime())) {
    throw new BadRequestException('Las fechas del evento no son válidas.');
  }
  if (termina.getTime() <= inicia.getTime()) {
    throw new BadRequestException('La hora de fin tiene que ser posterior a la de inicio.');
  }
  if (termina.getTime() - inicia.getTime() > MAX_DURACION_EVENTO_MS) {
    throw new BadRequestException('Un evento no puede durar más de 60 días.');
  }
  return limpio;
}

@Injectable()
export class LmsService {
  constructor(
    private readonly prisma: PrismaService,
    /**
     * A-01 — avisa a la familia. Opcional: es de mejor esfuerzo y las pruebas
     * que construyen el servicio a mano no lo necesitan; `EscuelaModule` lo
     * provee y una prueba de cableado lo comprueba.
     */
    @Optional() private readonly avisosAcademicos?: AvisosAcademicosService,
  ) {}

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
      // Un grupo archivado ya no es un destino de nadie: no sale en los selectores.
      where: { tenantId, archivadoEn: null, ...(alcance ? { id: { in: alcance.grupoIds } } : {}) },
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

  /**
   * Familia y alumno no ven una tarea antes de `abreEn`: es el «disponible
   * desde» de Blackboard y Canvas. Sin esto un examen programado para el
   * viernes enseñaba su enunciado y su rúbrica desde que el maestro lo
   * capturaba (auditoría 02-12-2026). Tampoco el material ligado a ella.
   */
  private soloAbiertas(alcance: AlcanceAula | undefined, ahora: Date) {
    if (!alcance?.alumnoIds) return {};
    // Tanda 2: tampoco ven lo que está en una unidad en borrador o programada.
    return { AND: [{ OR: [{ abreEn: null }, { abreEn: { lte: ahora } }] }, dondeUnidadPublicada(ahora)] };
  }

  private materialVisible(alcance: AlcanceAula | undefined, ahora: Date) {
    if (!alcance?.alumnoIds) return {};
    return {
      AND: [
        { OR: [{ tareaId: null }, { tarea: { AND: [{ OR: [{ abreEn: null }, { abreEn: { lte: ahora } }] }, dondeUnidadPublicada(ahora)] } }] },
        dondeUnidadPublicada(ahora),
      ],
    };
  }

  cursos(tenantId: string, alcance?: AlcanceAula, ahora = new Date()) {
    const familia = !!alcance?.alumnoIds;
    return this.prisma.curso.findMany({
      where: { tenantId, ...this.recorteDeCursos(alcance) },
      include: {
        grupo: true,
        tareas: {
          where: this.soloAbiertas(alcance, ahora),
          include: {
            // Cuántos del grupo entregaron y cuántos comentarios públicos hay es dato del personal: la
            // familia y el alumno no reciben `_count` (Prisma rechaza un `select` con todo en false).
            ...(familia ? {} : { _count: { select: { entregas: true, comentarios: true } } }),
            cuestionario: { select: { id: true, minutos: true } },
          },
        },
        materiales: { where: this.materialVisible(alcance, ahora), select: MATERIAL_VISIBLE },
        _count: {
          select: {
            materiales: { where: this.materialVisible(alcance, ahora) },
            tareas: { where: this.soloAbiertas(alcance, ahora) },
          },
        },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async curso(tenantId: string, cursoId: string, alcance?: AlcanceAula, ahora = new Date()) {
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
        materiales: { where: this.materialVisible(alcance, ahora), orderBy: { creadoEn: 'desc' }, select: MATERIAL_VISIBLE },
        tareas: {
          where: this.soloAbiertas(alcance, ahora),
          include: {
            // Tanda 2: para agrupar por unidad en la vista del alumno y la familia.
            unidad: { select: { id: true, titulo: true, orden: true } },
            // El hilo público de la tarea ya no lo ve la familia ni el alumno (05-12-2026, d): su
            // conversación es la privada con el maestro. El personal conserva lo que ya estaba.
            comentarios: alcance?.alumnoIds ? false : { orderBy: { creadoEn: 'asc' } },
            entregas: alcance?.alumnoIds
              ? {
                  where: { alumnoId: { in: alcance.alumnoIds } },
                  // Sin el borrador: la nota sin publicar no sale hacia la familia.
                  select: {
                    id: true,
                    tareaId: true,
                    alumnoId: true,
                    enviadaEn: true,
                    calificacion: true,
                    observacion: true,
                    calificadaEn: true,
                    exenta: true,
                  },
                }
              : alcance?.cursoIds && !alcance.cursoIdsCalificables?.includes(cursoId)
                ? false
                : true,
            rubrica: {
              include: { criterios: { include: { niveles: { orderBy: { orden: 'asc' } } } } },
            },
            // Qué tareas son cuestionario (para pintar «Contestar» en vez de «Entregar»); sin preguntas.
            cuestionario: { select: { id: true, minutos: true, mostrarRespuestas: true } },
          },
          orderBy: { titulo: 'asc' },
        },
        rubricas: {
          include: { criterios: { include: { niveles: { orderBy: { orden: 'asc' } } } } },
        },
      },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    // La forma de la respuesta no cambia para la familia y el alumno: `comentarios` llega, vacío.
    if (alcance?.alumnoIds) {
      return { ...curso, tareas: curso.tareas.map((t) => ({ ...t, comentarios: [] as unknown[] })) };
    }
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
    // El grupo es de este plantel y no está archivado: archivar es «sin alumnos ni cursos», y un curso nuevo lo
    // contradiría (el selector de la pantalla ya lo oculta, pero la API no puede fiarse de la pantalla).
    const grupo = await this.prisma.grupoEscolar.findFirst({
      where: { id: grupoId, tenantId },
      select: { nombre: true, archivadoEn: true },
    });
    if (!grupo) throw new NotFoundException('Grupo no encontrado en este plantel');
    if (grupo.archivadoEn) {
      throw new BadRequestException(`El grupo «${grupo.nombre}» está archivado: restáuralo o elige otro grupo.`);
    }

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
      // Bloque 3: la clase nueva de un grupo inscribe a todo el grupo activo.
      await inscribirGrupoEnCurso(tx, tenantId, creado.id);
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

  async crearTarea(
    cursoId: string,
    titulo: string,
    descripcion: string,
    venceEn?: Date,
    rubricaId?: string,
  ) {
    // Si el curso pondera por categorías, la tarea nueva entra en la primera:
    // sin categoría no contaría para el promedio y nadie lo notaría. El
    // maestro la cambia en el libro.
    const primera = await this.prisma.categoriaEvaluacion.findFirst({
      where: { cursoId },
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      select: { id: true },
    });
    const tarea = await this.prisma.tarea.create({
      data: { cursoId, titulo, descripcion, venceEn, rubricaId, categoriaId: primera?.id ?? null },
    });
    // A-01 — la tarea ya existe: a cada tutor del grupo le llega un aviso TAREA.
    await this.avisosAcademicos?.tareaNueva(tarea.id);
    return tarea;
  }

  /** Solo URL — no subimos binarios de menores. */
  agregarMaterial(cursoId: string, titulo: string, url: string, tareaId?: string) {
    return this.prisma.materialCurso.create({
      data: { cursoId, titulo, url, tareaId },
    });
  }

  /**
   * El hilo PÚBLICO de una tarea, solo para el personal (decisión de Adam, 05-12-2026, d).
   *
   * Era un hilo que leía todo el grupo y mostraba el nombre de menores y de sus familias. Ya
   * no se escribe ahí (ver `AulaController.comentar`) ni lo leen la familia o el alumno: la
   * conversación de una tarea es privada entre el maestro, ese alumno y su familia
   * (`ComentarioPrivado`). Lo que ya se había escrito se conserva y lo lee solo el personal.
   */
  comentarios(tareaId: string) {
    return this.prisma.comentarioTarea.findMany({
      where: { tareaId },
      include: {
        autorUsuario: { select: { id: true, nombre: true, rol: true, email: true } },
        autorTutor: { select: { id: true, nombre: true, email: true } },
      },
      orderBy: { creadoEn: 'asc' },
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
            : alcance
              ? // Dirección con nivel o carrera: las sueltas del plantel y las de sus grupos.
                { OR: [{ cursoId: null }, { curso: { grupoId: { in: alcance.grupoIds } } }] }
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

  eventosCalendario(tenantId: string, desde?: Date, hasta?: Date, alcance?: AlcanceAula) {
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

  crearEvento(tenantId: string, titulo: string, inicia: Date, termina: Date, cursoId?: string) {
    const limpio = validarEvento(titulo, inicia, termina);
    return this.prisma.eventoCalendario.create({
      data: { tenantId, titulo: limpio, inicia, termina, cursoId },
    });
  }

  /**
   * El evento tal como está, para decidir quién puede tocarlo. Un evento de
   * otro colegio es inexistente, no prohibido: no se confirma que exista.
   */
  async eventoDelPlantel(tenantId: string, eventoId: string) {
    const ev = await this.prisma.eventoCalendario.findFirst({
      where: { id: eventoId, tenantId },
      select: { id: true, cursoId: true, titulo: true, inicia: true, termina: true },
    });
    if (!ev) throw new NotFoundException('Evento no encontrado');
    return ev;
  }

  /**
   * Corregir un evento: título y horario. La materia no se cambia aquí: mover
   * un evento de «una materia» a «todo el plantel» cambia quién lo ve (todas
   * las familias), y eso es dar de alta otro evento, no corregir este.
   */
  async actualizarEvento(
    tenantId: string,
    eventoId: string,
    cambios: { titulo?: string; inicia?: Date; termina?: Date },
  ) {
    const ev = await this.eventoDelPlantel(tenantId, eventoId);
    const titulo = cambios.titulo ?? ev.titulo;
    const inicia = cambios.inicia ?? ev.inicia;
    const termina = cambios.termina ?? ev.termina;
    const limpio = validarEvento(titulo, inicia, termina);
    return this.prisma.eventoCalendario.update({
      where: { id: ev.id },
      data: { titulo: limpio, inicia, termina },
    });
  }

  async borrarEvento(tenantId: string, eventoId: string) {
    const ev = await this.eventoDelPlantel(tenantId, eventoId);
    await this.prisma.eventoCalendario.delete({ where: { id: ev.id } });
    return { id: ev.id, borrado: true };
  }

  /**
   * Alta de un día sin clases. Es la misma tabla que decide qué día cuenta
   * como falta (`DiaNoLaborable`), así que se valida en serio: una fecha mal
   * escrita es un aviso de «su hijo no llegó» a todo el plantel.
   */
  async crearDiaNoLaborable(
    tenantId: string,
    datos: { fecha: string; tipo: string; motivo?: string; nivel?: string | null },
  ) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha ?? '') ||
      Number.isNaN(Date.parse(`${datos.fecha}T00:00:00.000Z`))
    ) {
      throw new BadRequestException('La fecha tiene que venir como AAAA-MM-DD.');
    }
    if (!TIPOS_DIA_NO_LABORABLE.includes(datos.tipo as never)) {
      throw new BadRequestException('Tipo de día no laborable desconocido.');
    }
    if (datos.nivel != null && !NIVELES.includes(datos.nivel as never)) {
      throw new BadRequestException('Nivel escolar desconocido.');
    }
    const motivo = (datos.motivo ?? '').trim();
    if (motivo.length > 160) {
      throw new BadRequestException('El motivo no puede pasar de 160 caracteres.');
    }
    const fecha = new Date(`${datos.fecha}T00:00:00.000Z`);
    const nivel = (datos.nivel ?? null) as never;
    const ya = await this.prisma.diaNoLaborable.findFirst({
      where: { tenantId, fecha, nivel },
      select: { id: true },
    });
    if (ya) {
      throw new BadRequestException({
        error: 'DIA_YA_REGISTRADO',
        message: 'Ese día ya está marcado como no laborable para ese nivel.',
      });
    }
    const f = await this.prisma.diaNoLaborable.create({
      data: { tenantId, fecha, tipo: datos.tipo as never, motivo, nivel },
    });
    return {
      id: f.id,
      fecha: f.fecha.toISOString().slice(0, 10),
      tipo: f.tipo,
      motivo: f.motivo,
      nivel: f.nivel,
    };
  }

  async borrarDiaNoLaborable(tenantId: string, diaId: string) {
    const d = await this.prisma.diaNoLaborable.findFirst({
      where: { id: diaId, tenantId },
      select: { id: true },
    });
    if (!d) throw new NotFoundException('Día no laborable no encontrado');
    await this.prisma.diaNoLaborable.delete({ where: { id: d.id } });
    return { id: d.id, borrado: true };
  }

  /**
   * Entrega de tarea. Si el actor es TUTOR, alumnoId debe estar en RelacionTutorAlumno.
   */
  async entregar(tareaId: string, alumnoId: string, actor: { usuarioId: string; rol: string }) {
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

    // CUENTAS-F1 — segunda llave: un alumno solo entrega por su propia ficha.
    if (actor.rol === 'ALUMNO') {
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: actor.usuarioId },
        select: { alumnoId: true },
      });
      if (!usuario?.alumnoId || usuario.alumnoId !== alumnoId) {
        throw new ForbiddenException('Solo puedes entregar tus propias tareas');
      }
    }

    // T1-CALIFICAR — `registradaPorId` llevaba desde la migración
    // `20260907120000` sin nadie que lo escribiera. No es lo mismo que el
    // trabajo lo registre la madre desde el portal que el maestro desde el
    // aula, y sin esta columna la diferencia solo se reconstruía yendo a
    // `Bitacora`. Se escribe también al reentregar, porque `enviadaEn` se
    // refresca: quien vuelve a pulsar «entregado» es quien queda anotado.
    // CUENTAS-F1 — la familia y el alumno marcan «entregado» una vez. Volver a
    // pulsar no puede mover `enviadaEn` (convertiría en tarde una entrega a
    // tiempo, o una ya registrada en papel por el maestro) ni pisar quién la
    // registró. El maestro y dirección sí pueden re-registrar.
    if (actor.rol === 'ALUMNO' || actor.rol === 'TUTOR') {
      // ENTREGAS-F2 — «marcar entregado» sin contenido respeta las mismas reglas
      // que un intento: no abre antes, no entra después del cierre, y una
      // tarea que pide archivo o texto se entrega por intentos (auditoría 02-12).
      const tarea = await this.prisma.tarea.findUnique({
        where: { id: tareaId },
        include: { cuestionario: { select: { id: true } } },
      });
      if (tarea) {
        if (tarea.cuestionario) {
          throw new BadRequestException('Esta tarea es un cuestionario: se contesta en línea.');
        }
        if (tarea.tipoEntrega === 'ARCHIVO' || tarea.tipoEntrega === 'TEXTO') {
          throw new BadRequestException(
            'Esta tarea se entrega con archivo o texto, desde «Entregar».',
          );
        }
        if (tarea.tipoEntrega === 'PAPEL') {
          throw new BadRequestException('Esta tarea se entrega en papel; la registra el maestro.');
        }
        const excepcion = await this.prisma.excepcionTarea.findUnique({
          where: { tareaId_alumnoId: { tareaId, alumnoId } },
        });
        const v = puedeEnviarIntento({ ...tarea, intentosMax: null }, 0, new Date(), excepcion);
        if (!v.permitido) {
          throw new ForbiddenException({
            error: v.motivo,
            message:
              v.motivo === 'AUN_NO_ABRE' ? 'La tarea todavía no abre.' : 'La tarea ya cerró.',
          });
        }
      }
      const previa = await this.prisma.entrega.findUnique({
        where: { tareaId_alumnoId: { tareaId, alumnoId } },
      });
      if (previa) return previa;
    }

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
        // Con niveles: la bandeja califica por rúbrica eligiendo el nivel de cada criterio.
        rubrica: {
          include: {
            criterios: {
              orderBy: { nombre: 'asc' },
              include: { niveles: { orderBy: { orden: 'asc' } } },
            },
          },
        },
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
        calificacionBorrador: true,
        observacionBorrador: true,
        calificadaEn: true,
        calificadaPor: { select: { id: true, nombre: true, email: true } },
        registradaPor: { select: { id: true, nombre: true, email: true, rol: true } },
      },
    });

    const alumnos = await this.prisma.alumno.findMany({
      where: {
        tenantId,
        OR: [
          // Bloque 3: la lista del curso son sus inscritos, no los del grupo.
          { ...inscritosEn(tarea.curso.id), activo: true },
          ...(entregas.length > 0 ? [{ id: { in: entregas.map((e) => e.alumnoId) } }] : []),
        ],
      },
      select: {
        id: true,
        activo: true,
        inscripcionesSeccion: { where: { cursoId: tarea.curso.id, estado: 'INSCRITO' }, select: { id: true } },
        persona: { select: { nombre: true } },
      },
    });

    const porAlumno = new Map(entregas.map((e) => [e.alumnoId, e]));
    // Quién entregó por la plataforma (con intentos) y si el último está
    // devuelto: esas filas se califican abriendo la entrega, no aquí.
    const intentos = await this.prisma.intentoEntrega.findMany({
      where: { tareaId: tarea.id },
      orderBy: { numero: 'desc' },
      select: { alumnoId: true, estado: true, calificacionBorrador: true },
    });
    const borradorIntento = new Map<string, number>();
    for (const i of intentos) if (i.calificacionBorrador !== null && !borradorIntento.has(i.alumnoId)) borradorIntento.set(i.alumnoId, i.calificacionBorrador);
    const ultimoEstado = new Map<string, string>();
    for (const i of intentos) if (!ultimoEstado.has(i.alumnoId)) ultimoEstado.set(i.alumnoId, i.estado);

    const filas = alumnos
      .map((a) => {
        const entrega = porAlumno.get(a.id) ?? null;
        return {
          alumnoId: a.id,
          nombre: a.persona.nombre,
          /** Falso = entregó y ya no está en el grupo (cambio de grupo o baja). */
          enElGrupo: a.activo && a.inscripcionesSeccion.length > 0,
          entregaId: entrega?.id ?? null,
          entrego: entrega !== null,
          enviadaEn: entrega?.enviadaEn ?? null,
          /** Entregó después de la hora. `null` si la tarea no vence. */
          fueraDePlazo:
            entrega && tarea.venceEn ? entrega.enviadaEn.getTime() > tarea.venceEn.getTime() : null,
          calificacion: entrega?.calificacion ?? null,
          observacion: entrega?.observacion ?? null,
          /** Sin publicar (notas en borrador): solo lo ve quien califica. */
          calificacionBorrador: entrega?.calificacionBorrador ?? borradorIntento.get(a.id) ?? null,
          observacionBorrador: entrega?.observacionBorrador ?? null,
          calificadaEn: entrega?.calificadaEn ?? null,
          calificadaPor: entrega?.calificadaPor ?? null,
          registradaPor: entrega?.registradaPor ?? null,
          conIntentos: ultimoEstado.has(a.id),
          devuelta: ultimoEstado.get(a.id) === 'DEVUELTO',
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
        porCalificar: filas.filter((f) => f.entrego && f.calificacion === null && !f.devuelta)
          .length,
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
      select: {
        id: true,
        calificacion: true,
        observacion: true,
        calificacionBorrador: true,
        observacionBorrador: true,
        tarea: { select: { notasEnBorrador: true } },
      },
    });
    if (!entrega) {
      throw new NotFoundException('Esa entrega no es de esta tarea');
    }
    // ENTREGAS-F2 — con intentos, la nota se pone en el intento y el resumen se
    // recalcula; escribirla aquí la pisaría el siguiente intento calificado.
    const conIntentos = await this.prisma.intentoEntrega.count({
      where: { tareaId, alumno: { entregas: { some: { id: entregaId } } } },
    });
    if (conIntentos > 0) {
      throw new BadRequestException(
        'Esta entrega tiene intentos: califica el intento, no el resumen.',
      );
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

    // Notas en borrador: se guardan aparte; la familia las ve al publicar.
    if (entrega.tarea?.notasEnBorrador) {
      return this.prisma.entrega.update({
        where: { id: entregaId },
        data: {
          calificacionBorrador: tocaNota ? calificacion : entrega.calificacionBorrador,
          observacionBorrador: tocaTexto ? observacion : entrega.observacionBorrador,
        },
      });
    }

    // Si no queda ni nota ni texto, la entrega vuelve a estar sin revisar.
    const revisada = calificacion !== null || observacion !== null;

    const guardada = await this.prisma.entrega.update({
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
    // A-01 — ya es visible para la familia. Lo que veía antes es lo que se leyó
    // arriba: si la nota y el comentario quedaron igual, no hay novedad.
    await this.avisosAcademicos?.calificaciones(tenantId, tareaId, [
      {
        alumnoId: guardada.alumnoId,
        antes: { calificacion: entrega.calificacion, observacion: entrega.observacion },
      },
    ]);
    return guardada;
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
      include: {
        rubrica: {
          include: { criterios: { include: { niveles: { orderBy: { orden: 'asc' } } } } },
        },
      },
    });
  }
}
