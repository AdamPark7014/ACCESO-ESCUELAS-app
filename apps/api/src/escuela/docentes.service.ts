import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { grupoEnAlcance } from '@escuela/dominio';
import { alcanceDeLaDireccion, exigirCursoIdEnAlcance } from './alcance-direccion';
import { docenteVigente, validarVigencia } from './dominio/lms';
import type { PapelDocenteDto } from './docentes.dto';
import { inscritosEnAlguno } from './inscripcion-seccion';

// S3-ACADEMICO
const ROLES_GESTION = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
/** Los roles que ven el plantel entero sin importar qué cursos den. */
const ROLES_PLANTEL_COMPLETO = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

/**
 * Quién da un curso, en qué papel y hasta cuándo.
 *
 * ── Por qué esto es una tabla y no un campo ──
 *
 * `Curso.docenteUsuarioId` admite uno y para siempre: no hay co-titular, ni
 * auxiliar, ni maestro de apoyo, ni la suplente de marzo — que además tiene
 * que dejar de ver el grupo en mayo, y con un campo suelto no hay forma de que
 * deje de verlo.
 *
 * ── La parte que de verdad importa: `hasta` ──
 *
 * Un maestro que sigue viendo un grupo que ya no da es una fuga de datos de
 * menores. Por eso la vigencia no se comprueba en cada pantalla: se resuelve
 * UNA vez aquí (`cursosVigentesDe`) y todo lo que necesita saber «qué cursos
 * son suyos» pasa por este servicio. Los sitios que hoy dependen de ello:
 *
 * - `CalificacionesService.upsert` — antes comparaba contra
 *   `Curso.docenteUsuarioId`, un campo congelado: una suplente vencida seguía
 *   pudiendo capturar.
 * - `AulaController` — grupos, cursos, curso y calendario, que devolvían el
 *   plantel entero a cualquier DOCENTE con sesión.
 * - `LmsService.exigirCursoDelDocente` — alta de tareas y materiales.
 *
 * `Curso.docenteUsuarioId` se conserva sin tocar: es el testigo contra el que
 * se puede comprobar la migración, y no lo lee ya ninguna decisión de acceso.
 */
/** Tope de cordura: una maestra con más de 300 tareas vivas ya no está leyendo una bandeja. */
const MAX_TAREAS_BANDEJA = 300;

/**
 * A-20 — qué entregas cuenta «Por calificar»: las que sí entregó alguien, que
 * no están exentas y que el maestro todavía no calificó (ni siquiera en
 * borrador). Exportado para que la prueba compruebe la regla y no solo la forma.
 */
export const POR_CALIFICAR = {
  calificacion: null,
  calificacionBorrador: null,
  exenta: false,
  creadaPorExencion: false,
} as const;

export interface TareaDeBandeja {
  id: string;
  titulo: string;
  venceEn: Date | null;
  cursoId: string;
  curso: string;
  grupo: string | null;
  /** Entregas registradas. */
  entregas: number;
  /** Entregaron y siguen sin nota: la cola de trabajo. */
  porCalificar: number;
  /** Alumnos activos del grupo. `alumnos - entregas` = quién no ha entregado. */
  alumnos: number;
}

@Injectable()
export class DocentesService {
  constructor(private readonly prisma: PrismaService) {}

  // ── La pregunta que responde todo lo demás ──────────────────────────────

  /**
   * Los cursos que este usuario da AHORA. Vacío si no da ninguno.
   *
   * El filtro va en SQL, no en memoria: son 39 cursos hoy, pero un plantel de
   * verdad tiene cientos y traerlos todos para descartarlos en Node sería la
   * misma fuga con más pasos.
   *
   * El `where` de aquí y `docenteVigente()` de `dominio/lms.ts` dicen lo mismo
   * con dos sintaxis: `desde <= ahora AND (hasta IS NULL OR hasta > ahora)`.
   * Si uno cambia, el otro también — la suite prueba el de dominio y el de
   * `lms.service.spec.ts` comprueba la forma del `where`.
   */
  async cursoIdsVigentes(
    tenantId: string,
    usuarioId: string,
    ahora: Date = new Date(),
  ): Promise<string[]> {
    const filas = await this.prisma.docenteCurso.findMany({
      where: {
        tenantId,
        usuarioId,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: { cursoId: true },
    });
    return [...new Set(filas.map((f) => f.cursoId))];
  }

  /**
   * Los grupos donde ese docente da clase hoy (sin papeles con alcance). Bloque 3: salen de los alumnos INSCRITOS
   * en sus cursos (más el grupo del curso, para una clase todavía sin alumnos). En grupo fijo da lo mismo que antes.
   * TODO bloque 5: en una sección abierta esto abre los grupos enteros de sus alumnos; el recorte fino es por alumno.
   */
  async grupoIdsQueDa(
    tenantId: string,
    usuarioId: string,
    ahora: Date = new Date(),
  ): Promise<string[]> {
    const cursoIds = await this.cursoIdsVigentes(tenantId, usuarioId, ahora);
    if (cursoIds.length === 0) return [];
    const [cursos, alumnos] = await Promise.all([
      this.prisma.curso.findMany({
        where: { tenantId, id: { in: cursoIds } },
        select: { grupoId: true },
      }),
      this.prisma.alumno.findMany({
        where: { tenantId, activo: true, ...inscritosEnAlguno(cursoIds) },
        select: { grupoId: true },
        distinct: ['grupoId'],
      }),
    ]);
    return [...new Set([...cursos, ...alumnos].map((c) => c.grupoId).filter((g): g is string => !!g))];
  }

  /**
   * CUENTAS-F1 — los grupos que este usuario VE por un papel con alcance
   * vigente: el suyo si es titular, todos los del nivel (ciclo vigente) si
   * coordina. Solo lectura: escribir sobre un curso sigue exigiendo darlo
   * (`puedeConCurso`).
   */
  async grupoIdsDeAlcance(
    tenantId: string,
    usuarioId: string,
    ahora: Date = new Date(),
    papeles?: Array<'COORDINADOR_NIVEL' | 'TITULAR_GRUPO' | 'COORDINADOR_PROGRAMA'>,
  ): Promise<string[]> {
    const asignaciones = await this.prisma.asignacionDeAlcance.findMany({
      where: {
        tenantId,
        usuarioId,
        ...(papeles ? { papel: { in: papeles } } : {}),
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: { papel: true, nivel: true, grupoId: true, programaId: true },
    });
    if (asignaciones.length === 0) return [];
    const idsDirectos = asignaciones
      .map((a) => a.grupoId)
      .filter((g): g is string => typeof g === 'string');
    // El grupo del titular también tiene que ser del ciclo vigente.
    const directos = idsDirectos.length
      ? (
          await this.prisma.grupoEscolar.findMany({
            where: { tenantId, id: { in: idsDirectos }, ciclo: { vigente: true } },
            select: { id: true },
          })
        ).map((g) => g.id)
      : [];
    const niveles = asignaciones
      .filter((a) => a.papel === 'COORDINADOR_NIVEL' && a.nivel)
      .map((a) => a.nivel!);
    const porNivel = niveles.length
      ? await this.prisma.grupoEscolar.findMany({
          where: { tenantId, nivel: { in: niveles }, ciclo: { vigente: true } },
          select: { id: true },
        })
      : [];
    // Coordinación de carrera: los grupos vigentes de su programa.
    const programas = asignaciones
      .filter((a) => a.papel === 'COORDINADOR_PROGRAMA' && a.programaId)
      .map((a) => a.programaId!);
    const porPrograma = programas.length
      ? await this.prisma.grupoEscolar.findMany({
          where: { tenantId, programaId: { in: programas }, ciclo: { vigente: true } },
          select: { id: true },
        })
      : [];
    return [
      ...new Set([...directos, ...porNivel.map((g) => g.id), ...porPrograma.map((g) => g.id)]),
    ];
  }

  /**
   * Los grupos que este usuario puede VER: los que da más los de sus papeles
   * con alcance. Es el recorte de lectura de alumnos, asistencia, boletas,
   * expediente e inasistencia.
   */
  async grupoIdsVigentes(
    tenantId: string,
    usuarioId: string,
    ahora: Date = new Date(),
  ): Promise<string[]> {
    const [daClase, deAlcance] = await Promise.all([
      this.grupoIdsQueDa(tenantId, usuarioId, ahora),
      this.grupoIdsDeAlcance(tenantId, usuarioId, ahora),
    ]);
    return [...new Set([...daClase, ...deAlcance])];
  }

  /** Cursos que puede VER en el aula: los que da más los de los grupos de su alcance. */
  async cursoIdsDeLectura(
    tenantId: string,
    usuarioId: string,
    ahora: Date = new Date(),
  ): Promise<string[]> {
    const [propios, grupos] = await Promise.all([
      this.cursoIdsVigentes(tenantId, usuarioId, ahora),
      this.grupoIdsDeAlcance(tenantId, usuarioId, ahora),
    ]);
    if (grupos.length === 0) return propios;
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, grupoId: { in: grupos } },
      select: { id: true },
    });
    return [...new Set([...propios, ...cursos.map((c) => c.id)])];
  }

  /** ¿Puede este actor tocar este curso? Staff de dirección sí; docente, solo el suyo y vigente. */
  async puedeConCurso(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    ahora: Date = new Date(),
  ): Promise<boolean> {
    if (ROLES_PLANTEL_COMPLETO.has(quien.rol)) {
      // Dirección toca cualquier curso DE SU PLANTEL, no el de otro colegio con el id en la mano
      // (auditoría 04-12-2026: escritura entre colegios).
      const delPlantel = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId }, select: { id: true } });
      if (!delPlantel) return false;
      // Dirección con nivel o carrera (05-12-2026, a): solo toca los cursos de lo suyo.
      const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
      if (alcance.tipo === 'TODO') return true;
      const curso = await this.prisma.curso.findFirst({
        where: { id: cursoId, tenantId },
        select: { grupo: { select: { nivel: true, programaId: true } } },
      });
      // Bloque 3: una sección sin grupo no tiene nivel que recortar (TODO bloque 5: por programa).
      return !!curso && (!curso.grupo || grupoEnAlcance(alcance, curso.grupo));
    }
    if (quien.rol !== 'DOCENTE') return false;
    const vigente = await this.prisma.docenteCurso.findFirst({
      where: {
        tenantId,
        cursoId,
        usuarioId: quien.id,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: { id: true },
    });
    return vigente !== null;
  }

  /** Los cursos de un docente, con grupo y materia. Para «mis grupos». */
  async misCursos(tenantId: string, quien: UsuarioActual, ahora: Date = new Date()) {
    const cursoIds = await this.cursoIdsVigentes(tenantId, quien.id, ahora);
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, id: { in: cursoIds } },
      include: {
        grupo: { select: { id: true, nombre: true, nivel: true } },
        materia: { select: { id: true, nombre: true } },
        docentes: {
          where: { OR: [{ hasta: null }, { hasta: { gt: ahora } }] },
          include: { usuario: { select: { id: true, nombre: true, email: true } } },
        },
      },
      orderBy: { nombre: 'asc' },
    });
    return {
      usuarioId: quien.id,
      vigenteAl: ahora,
      cursos,
      total: cursos.length,
    };
  }

  /**
   * La bandeja de la maestra: las tareas de los cursos que da HOY, con lo que
   * le falta por hacer en cada una.
   *
   * Existe porque «Mi jornada» no podía contestar «¿qué tengo por calificar?»
   * sin pedir las entregas tarea por tarea (una petición por tarea contra un
   * techo de 120 por minuto), y porque `misCursos` no trae tareas: el aviso de
   * «vence esta semana» de la portada leía `curso.tareas` y nunca salía.
   *
   * Cuatro consultas, no una por tarea ni por alumno. Sin nombres de alumnos:
   * solo cuentas.
   */
  async miBandeja(tenantId: string, quien: UsuarioActual, ahora: Date = new Date()) {
    const cursoIds = await this.cursoIdsVigentes(tenantId, quien.id, ahora);
    if (cursoIds.length === 0) return { vigenteAl: ahora, tareas: [] as TareaDeBandeja[] };

    const tareas = await this.prisma.tarea.findMany({
      where: { cursoId: { in: cursoIds }, curso: { tenantId } },
      select: {
        id: true,
        titulo: true,
        venceEn: true,
        cursoId: true,
        curso: { select: { nombre: true, grupoId: true, grupo: { select: { nombre: true } } } },
        _count: { select: { entregas: true } },
      },
      orderBy: [{ venceEn: 'desc' }],
      take: MAX_TAREAS_BANDEJA,
    });
    if (tareas.length === 0) return { vigenteAl: ahora, tareas: [] as TareaDeBandeja[] };

    // A-20 — «por calificar» es lo que el maestro todavía tiene que revisar.
    // `calificacion: null` solo no basta y mentía: contaba también las entregas
    // exentas (no cuentan para el promedio), las filas que existen solo porque
    // se exentó a alguien (no hay nada que calificar: nunca entregó) y las que
    // ya tienen nota guardada en borrador (ya las calificó; solo falta
    // «Publicar notas»).
    const sinNota = await this.prisma.entrega.groupBy({
      by: ['tareaId'],
      where: {
        tareaId: { in: tareas.map((t) => t.id) },
        ...POR_CALIFICAR,
      },
      _count: { _all: true },
    });
    const porCalificar = new Map(sinNota.map((f) => [f.tareaId, f._count._all]));

    // Bloque 3: cuántos alumnos tiene cada curso = sus inscritos activos.
    const matricula = await this.prisma.inscripcionSeccion.groupBy({
      by: ['cursoId'],
      where: { tenantId, cursoId: { in: [...new Set(tareas.map((t) => t.cursoId))] }, estado: 'INSCRITO', alumno: { activo: true } },
      _count: { _all: true },
    });
    const alumnosPorCurso = new Map(matricula.map((f) => [f.cursoId, f._count._all]));

    return {
      vigenteAl: ahora,
      tareas: tareas.map((t): TareaDeBandeja => ({
        id: t.id,
        titulo: t.titulo,
        venceEn: t.venceEn,
        cursoId: t.cursoId,
        curso: t.curso.nombre,
        grupo: t.curso.grupo?.nombre ?? null,
        entregas: t._count.entregas,
        porCalificar: porCalificar.get(t.id) ?? 0,
        alumnos: alumnosPorCurso.get(t.cursoId) ?? 0,
      })),
    };
  }

  // ── Alta, baja y cambio de papel ────────────────────────────────────────

  async listarDeCurso(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    ahora: Date = new Date(),
  ) {
    await this.exigirCurso(tenantId, cursoId);
    if (!(await this.puedeConCurso(tenantId, cursoId, quien, ahora))) {
      throw new ForbiddenException('No tienes acceso a este curso');
    }
    const filas = await this.prisma.docenteCurso.findMany({
      where: { tenantId, cursoId },
      include: { usuario: { select: { id: true, nombre: true, email: true, rol: true } } },
      orderBy: [{ papel: 'asc' }, { desde: 'asc' }],
    });
    return {
      cursoId,
      vigenteAl: ahora,
      docentes: filas.map((f) => ({
        id: f.id,
        usuario: f.usuario,
        papel: f.papel,
        desde: f.desde,
        hasta: f.hasta,
        vigente: docenteVigente({ desde: f.desde, hasta: f.hasta }, ahora),
      })),
    };
  }

  async asignar(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    datos: { usuarioId: string; papel?: PapelDocenteDto; desde?: string; hasta?: string | null },
  ) {
    this.exigirGestion(quien);
    await this.exigirCurso(tenantId, cursoId);
    // Poner a un docente en un curso le da el libro, las entregas y los expedientes de ese grupo: solo en SUS cursos.
    await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, cursoId);

    const usuario = await this.prisma.usuario.findFirst({
      where: { id: datos.usuarioId, tenantId },
      select: { id: true, nombre: true, email: true, rol: true },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado en este colegio');

    const desde = datos.desde ? new Date(datos.desde) : new Date();
    const hasta = datos.hasta ? new Date(datos.hasta) : null;
    const veredicto = validarVigencia(desde, hasta);
    if (!veredicto.ok) throw new BadRequestException(veredicto.mensaje);

    const papel = datos.papel ?? 'TITULAR';
    // `@@unique([cursoId, usuarioId, papel])`: el mismo adulto puede ser
    // titular hoy y suplente el año que viene, pero no dos veces lo mismo.
    const existente = await this.prisma.docenteCurso.findFirst({
      where: { cursoId, usuarioId: datos.usuarioId, papel },
    });
    if (existente) {
      throw new ConflictException(
        `${usuario.nombre ?? usuario.email} ya está como ${papel} en este curso desde ${existente.desde.toISOString()}. Edita esa asignación en vez de duplicarla.`,
      );
    }

    const creada = await this.prisma.docenteCurso.create({
      data: { tenantId, cursoId, usuarioId: datos.usuarioId, papel, desde, hasta },
      include: { usuario: { select: { id: true, nombre: true, email: true, rol: true } } },
    });

    return {
      ...creada,
      vigente: docenteVigente({ desde: creada.desde, hasta: creada.hasta }, new Date()),
      aviso:
        usuario.rol !== 'DOCENTE'
          ? `${usuario.email} tiene rol ${usuario.rol}, no DOCENTE. La asignación se guarda, pero las pantallas de aula filtran por rol.`
          : null,
    };
  }

  async actualizar(
    tenantId: string,
    asignacionId: string,
    quien: UsuarioActual,
    datos: { papel?: PapelDocenteDto; desde?: string; hasta?: string | null },
  ) {
    this.exigirGestion(quien);
    const fila = await this.exigirAsignacion(tenantId, asignacionId);
    await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, fila.cursoId);

    const desde = datos.desde ? new Date(datos.desde) : fila.desde;
    const hasta =
      datos.hasta === undefined ? fila.hasta : datos.hasta === null ? null : new Date(datos.hasta);
    const veredicto = validarVigencia(desde, hasta);
    if (!veredicto.ok) throw new BadRequestException(veredicto.mensaje);

    if (datos.papel && datos.papel !== fila.papel) {
      const choque = await this.prisma.docenteCurso.findFirst({
        where: { cursoId: fila.cursoId, usuarioId: fila.usuarioId, papel: datos.papel },
      });
      if (choque) {
        throw new ConflictException(
          `Ese usuario ya tiene una asignación como ${datos.papel} en este curso.`,
        );
      }
    }

    const actualizada = await this.prisma.docenteCurso.update({
      where: { id: asignacionId },
      data: { ...(datos.papel ? { papel: datos.papel } : {}), desde, hasta },
      include: { usuario: { select: { id: true, nombre: true, email: true, rol: true } } },
    });

    const ahora = new Date();
    return {
      ...actualizada,
      vigente: docenteVigente({ desde: actualizada.desde, hasta: actualizada.hasta }, ahora),
      dejaDeVerElCurso:
        actualizada.hasta !== null && actualizada.hasta.getTime() <= ahora.getTime()
          ? 'Ya no ve este curso ni sus alumnos.'
          : actualizada.hasta,
    };
  }

  /**
   * Quitar a un docente NO borra la fila: le pone `hasta`.
   *
   * Borrarla dejaría el curso sin memoria de quién lo dio en marzo, que es
   * justo lo que hay que poder contestar cuando alguien pregunta quién
   * capturó una calificación.
   */
  async terminar(tenantId: string, asignacionId: string, quien: UsuarioActual, hastaISO?: string) {
    this.exigirGestion(quien);
    const fila = await this.exigirAsignacion(tenantId, asignacionId);
    await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, fila.cursoId);
    const hasta = hastaISO ? new Date(hastaISO) : new Date();
    const veredicto = validarVigencia(fila.desde, hasta);
    if (!veredicto.ok) throw new BadRequestException(veredicto.mensaje);

    const cerrada = await this.prisma.docenteCurso.update({
      where: { id: asignacionId },
      data: { hasta },
      include: { usuario: { select: { id: true, nombre: true, email: true } } },
    });
    return {
      ...cerrada,
      vigente: docenteVigente({ desde: cerrada.desde, hasta: cerrada.hasta }, new Date()),
      nota: 'La fila se conserva: el curso tiene que recordar quién lo dio.',
    };
  }

  // ── Migración desde `Curso.docenteUsuarioId` ────────────────────────────

  async vistaPreviaMigracion(tenantId: string) {
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId },
      select: { id: true, nombre: true, docenteUsuarioId: true },
    });
    const conDocente = cursos.filter((c) => c.docenteUsuarioId);
    const yaMigrados = await this.prisma.docenteCurso.findMany({
      where: { tenantId, papel: 'TITULAR' },
      select: { cursoId: true, usuarioId: true },
    });
    const yaHay = new Set(yaMigrados.map((d) => `${d.cursoId}|${d.usuarioId}`));

    const usuarios = await this.prisma.usuario.findMany({
      where: { tenantId, id: { in: conDocente.map((c) => c.docenteUsuarioId as string) } },
      select: { id: true },
    });
    const existen = new Set(usuarios.map((u) => u.id));

    return {
      cursosTotales: cursos.length,
      cursosConDocente: conDocente.length,
      cursosSinDocente: cursos.length - conDocente.length,
      yaMigrados: conDocente.filter((c) => yaHay.has(`${c.id}|${c.docenteUsuarioId}`)).length,
      seCrearian: conDocente.filter(
        (c) =>
          !yaHay.has(`${c.id}|${c.docenteUsuarioId}`) && existen.has(c.docenteUsuarioId as string),
      ).length,
      docenteInexistente: conDocente
        .filter((c) => !existen.has(c.docenteUsuarioId as string))
        .map((c) => ({ cursoId: c.id, nombre: c.nombre, docenteUsuarioId: c.docenteUsuarioId })),
      criterio:
        'Cada Curso.docenteUsuarioId se vuelve un DocenteCurso con papel TITULAR, desde = inicio del ciclo del grupo, hasta = null. El campo viejo no se toca.',
    };
  }

  /**
   * Pasa `Curso.docenteUsuarioId` a `DocenteCurso` con papel TITULAR.
   *
   * Solo inserta: `Curso.docenteUsuarioId` se queda intacto como testigo, así
   * que deshacer es borrar las filas TITULAR que coinciden con él y el estado
   * anterior vuelve exacto.
   */
  async migrarDesdeCurso(tenantId: string, quien: UsuarioActual) {
    this.exigirGestion(quien);
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, docenteUsuarioId: { not: null } },
      select: {
        id: true,
        nombre: true,
        docenteUsuarioId: true,
        grupo: { select: { ciclo: { select: { inicia: true } } } },
      },
    });

    const usuarios = await this.prisma.usuario.findMany({
      where: { tenantId, id: { in: cursos.map((c) => c.docenteUsuarioId as string) } },
      select: { id: true },
    });
    const existen = new Set(usuarios.map((u) => u.id));

    let creados = 0;
    let yaEstaban = 0;
    const omitidos: { cursoId: string; motivo: string }[] = [];

    for (const curso of cursos) {
      const usuarioId = curso.docenteUsuarioId as string;
      if (!existen.has(usuarioId)) {
        omitidos.push({ cursoId: curso.id, motivo: `El usuario ${usuarioId} ya no existe.` });
        continue;
      }
      const existente = await this.prisma.docenteCurso.findFirst({
        where: { cursoId: curso.id, usuarioId, papel: 'TITULAR' },
      });
      if (existente) {
        yaEstaban += 1;
        continue;
      }
      // `desde` = arranque del ciclo del grupo, no `now()`: el titular lleva
      // dando el curso desde que empezó el año, y con `now()` cualquier
      // consulta con fecha anterior lo vería como que no lo daba.
      await this.prisma.docenteCurso.create({
        data: {
          tenantId,
          cursoId: curso.id,
          usuarioId,
          papel: 'TITULAR',
          desde: curso.grupo?.ciclo?.inicia ?? new Date(),
          hasta: null,
        },
      });
      creados += 1;
    }

    const total = await this.prisma.docenteCurso.count({ where: { tenantId } });
    return {
      cursosConDocente: cursos.length,
      asignacionesCreadas: creados,
      yaExistian: yaEstaban,
      omitidos,
      asignacionesTotales: total,
      reversible:
        'Curso.docenteUsuarioId no se tocó. POST .../docentes/migrar/deshacer borra exactamente las filas TITULAR que coinciden con él.',
    };
  }

  async deshacerMigracion(tenantId: string, quien: UsuarioActual) {
    this.exigirGestion(quien);
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, docenteUsuarioId: { not: null } },
      select: { id: true, docenteUsuarioId: true },
    });
    let borradas = 0;
    for (const curso of cursos) {
      const { count } = await this.prisma.docenteCurso.deleteMany({
        where: {
          tenantId,
          cursoId: curso.id,
          usuarioId: curso.docenteUsuarioId as string,
          papel: 'TITULAR',
        },
      });
      borradas += count;
    }
    const quedan = await this.prisma.docenteCurso.count({ where: { tenantId } });
    return {
      asignacionesBorradas: borradas,
      asignacionesQueQuedan: quedan,
      nota: 'Solo se borran las TITULAR que coinciden con Curso.docenteUsuarioId; las creadas a mano se conservan.',
    };
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  private exigirGestion(quien: UsuarioActual) {
    if (!ROLES_GESTION.has(quien.rol)) {
      throw new ForbiddenException('Asignar docentes a cursos es de dirección o administración.');
    }
  }

  private async exigirCurso(tenantId: string, cursoId: string) {
    const curso = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId } });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    return curso;
  }

  private async exigirAsignacion(tenantId: string, id: string) {
    const fila = await this.prisma.docenteCurso.findFirst({ where: { id, tenantId } });
    if (!fila) throw new NotFoundException('Asignación de docente no encontrada');
    return fila;
  }
}
