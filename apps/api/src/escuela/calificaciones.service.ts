import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  alcanceDeLaDireccion,
  alcanceParaListar,
  dondeAlumno,
  exigirAlumnoEnAlcance,
  negarFueraDeAlcance,
} from './alcance-direccion';
import type { UsuarioActual } from '../auth/tipos';
import {
  armarSnapshot,
  esAprobatoria,
  promedioDePeriodo,
  puedeCapturarseEn,
  validarCalificacion,
} from './dominio/boleta';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { DocentesService } from './docentes.service';
import { PeriodosService } from './periodos.service';

const ROLES_STAFF = new Set(['ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN']);

/**
 * Lo único del alumno que viaja con una boleta: lo que pintan la hoja, la lista y las apps (nombre, nivel y grupo
 * para el membrete y para `presentacionDeBoleta`). Antes viajaban el alumno y la persona enteros —CURP, `familiaId`,
 * correo, teléfono, fechas de consentimiento biométrico— a cualquier rol que abriera la lista, maestros incluidos.
 */
const ALUMNO_DE_BOLETA = {
  select: {
    id: true,
    nivel: true,
    grupoId: true,
    persona: { select: { nombre: true } },
    grupo: { select: { id: true, nombre: true, grado: true } },
  },
} as const;
const ROLES_PUBLICAR = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
const ROLES_UPSERT_LIBRE = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

@Injectable()
export class CalificacionesService {
  constructor(
    private readonly prisma: PrismaService,
    // S3-ACADEMICO
    private readonly docentes: DocentesService,
    private readonly periodos: PeriodosService,
    /** A-01 — avisa a la familia; opcional por la misma razón que en `LmsService`. */
    @Optional() private readonly avisosAcademicos?: AvisosAcademicosService,
  ) {}

  async upsert(
    tenantId: string,
    quien: UsuarioActual,
    datos: {
      alumnoId: string;
      cursoId: string;
      periodo: string;
      valor: number;
      comentario?: string;
    },
  ) {
    const curso = await this.prisma.curso.findFirst({
      where: { id: datos.cursoId, tenantId },
      include: { grupo: { select: { cicloId: true } } },
    });
    if (!curso) throw new NotFoundException('Curso no encontrado');

    // S3-ACADEMICO — antes se comparaba contra `Curso.docenteUsuarioId`, que
    // es un campo congelado: una suplente con `hasta` vencido seguía pudiendo
    // capturar, y un co-titular legítimo no podía. Ahora manda `DocenteCurso`
    // y su vigencia.
    if (!ROLES_UPSERT_LIBRE.has(quien.rol)) {
      const puede = await this.docentes.puedeConCurso(tenantId, datos.cursoId, quien);
      if (!puede) {
        throw new ForbiddenException(
          'Solo quien da el curso actualmente, o un administrador, puede capturar calificaciones',
        );
      }
    }

    // S3-ACADEMICO — el API no validaba rango: el 8 de un docente convivía en
    // la misma boleta con un 85 y nada avisaba.
    const lectura = validarCalificacion(datos.valor);
    if (!lectura.ok) throw new BadRequestException({ error: lectura.codigo, message: lectura.mensaje });

    // S3-ACADEMICO — y el periodo era una cadena libre, así que «2do
    // bimestre», «Bimestre 2» y «B2» eran tres periodos distintos. En cuanto
    // el ciclo tiene catálogo, la cadena tiene que estar en él y el periodo
    // tiene que estar abierto.
    const avisoPeriodo = await this.exigirPeriodoAbierto(
      tenantId,
      curso.grupo?.cicloId ?? null,
      datos.periodo,
    );

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: datos.alumnoId, tenantId },
      include: { grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    // Dirección con nivel o carrera: solo califica a los suyos.
    exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);

    const guardada = await this.prisma.calificacion.upsert({
      where: {
        alumnoId_cursoId_periodo: {
          alumnoId: datos.alumnoId,
          cursoId: datos.cursoId,
          periodo: datos.periodo,
        },
      },
      update: {
        valor: lectura.valor,
        comentario: datos.comentario ?? '',
      },
      create: {
        tenantId,
        alumnoId: datos.alumnoId,
        cursoId: datos.cursoId,
        periodo: datos.periodo,
        valor: lectura.valor,
        comentario: datos.comentario ?? '',
      },
      include: { curso: true },
    });

    return {
      ...guardada,
      aprobatoria: esAprobatoria(guardada.valor),
      ...(avisoPeriodo ? { aviso: avisoPeriodo } : {}),
    };
  }

  /**
   * S3-ACADEMICO — el catálogo de periodos manda… en cuanto existe.
   *
   * Si el ciclo todavía no tiene periodos dados de alta, se deja pasar con un
   * aviso: exigir el catálogo en un colegio que aún no lo ha migrado dejaría
   * a los maestros sin poder capturar de la noche a la mañana. En cuanto hay
   * aunque sea un periodo, la cadena tiene que estar en él — que es lo que
   * impide que vuelvan a aparecer tres nombres para el mismo bimestre.
   */
  private async exigirPeriodoAbierto(
    tenantId: string,
    cicloId: string | null,
    nombrePeriodo: string,
  ): Promise<string | null> {
    if (!cicloId) return 'El grupo del curso no tiene ciclo; no se pudo comprobar el periodo.';

    const catalogo = await this.prisma.periodoEvaluacion.count({ where: { tenantId, cicloId } });
    if (catalogo === 0) {
      return 'Este ciclo todavía no tiene periodos en el catálogo, así que la cadena no se validó. Migra los periodos para que deje de ser texto libre.';
    }

    const periodo = await this.periodos.porNombre(tenantId, cicloId, nombrePeriodo);
    const veredicto = puedeCapturarseEn(periodo);
    if (!veredicto.ok) {
      if (veredicto.codigo === 'PERIODO_CERRADO') {
        throw new ConflictException({ error: veredicto.codigo, message: veredicto.mensaje });
      }
      throw new BadRequestException({ error: veredicto.codigo, message: veredicto.mensaje });
    }
    return null;
  }

  async listarPorAlumno(tenantId: string, alumnoId: string, quien: UsuarioActual) {
    await this.exigirLecturaAlumno(tenantId, alumnoId, quien);
    return this.prisma.calificacion.findMany({
      where: { tenantId, alumnoId },
      include: { curso: true },
      orderBy: [{ periodo: 'asc' }, { curso: { nombre: 'asc' } }],
    });
  }

  async listarBoletas(
    tenantId: string,
    quien: UsuarioActual,
    alumnoId?: string,
  ) {
    // El alumno con cuenta propia (A-17), de cualquier nivel: solo SU boleta y solo publicada. Cualquier otro
    // `alumnoId` es un 403. La restricción va en la consulta (`alumnoId` y `publicada: true`), no se filtra después.
    if (quien.rol === 'ALUMNO') {
      const propio = await this.alumnoQueVeSuBoleta(tenantId, quien);
      if (alumnoId && alumnoId !== propio) {
        throw new ForbiddenException('Solo puedes ver tu propia boleta');
      }
      const filas = await this.prisma.boleta.findMany({
        where: { tenantId, publicada: true, alumnoId: propio },
        include: {
          // El grupo viaja para el membrete de la hoja y para saber qué versión de la boleta le toca (con `nivel` y
          // `grado`, `presentacionDeBoleta`): la pantalla no puede pedir el padrón (403).
          alumno: ALUMNO_DE_BOLETA,
          ciclo: true,
          periodoEval: true,
        },
        orderBy: { publicadaEn: 'desc' },
      });
      return filas.map((b) => this.conPromedio(b));
    }

    if (quien.rol === 'TUTOR') {
      const alumnoIds = await this.idsAlumnosDelTutor(quien.id);
      if (alumnoId && !alumnoIds.includes(alumnoId)) {
        throw new ForbiddenException('No puedes ver boletas de este alumno');
      }
      const filas = await this.prisma.boleta.findMany({
        where: {
          tenantId,
          publicada: true,
          alumnoId: alumnoId ?? { in: alumnoIds },
        },
        include: {
          alumno: ALUMNO_DE_BOLETA,
          ciclo: true,
          periodoEval: true, // S3-ACADEMICO
        },
        orderBy: { publicadaEn: 'desc' },
      });
      return filas.map((b) => this.conPromedio(b));
    }

    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (grupoIds.length === 0) return [];
      const deMisGrupos = await this.prisma.alumno.findMany({
        where: {
          tenantId,
          grupoId: { in: grupoIds },
          ...(alumnoId ? { id: alumnoId } : {}),
        },
        select: { id: true },
      });
      const ids = deMisGrupos.map((a) => a.id);
      if (alumnoId && !ids.includes(alumnoId)) {
        throw new ForbiddenException('No puedes ver boletas de ese alumno');
      }
      if (ids.length === 0) return [];
      const filas = await this.prisma.boleta.findMany({
        where: { tenantId, alumnoId: { in: ids } },
        include: {
          alumno: ALUMNO_DE_BOLETA,
          ciclo: true,
          periodoEval: true,
        },
        orderBy: [{ periodo: 'asc' }, { alumnoId: 'asc' }],
      });
      return filas.map((b) => this.conPromedio(b));
    }

    if (!ROLES_STAFF.has(quien.rol)) {
      throw new ForbiddenException('Sin permiso para ver boletas');
    }

    // Dirección con nivel o carrera: solo las boletas de sus alumnos.
    const alcance = await alcanceParaListar(this.prisma, tenantId, quien);
    const filas = await this.prisma.boleta.findMany({
      where: {
        tenantId,
        ...(alumnoId ? { alumnoId } : {}),
        ...(alcance.tipo !== 'TODO' ? { alumno: dondeAlumno(alcance) } : {}),
      },
      include: {
        alumno: ALUMNO_DE_BOLETA,
        ciclo: true,
        periodoEval: true, // S3-ACADEMICO
      },
      orderBy: [{ periodo: 'asc' }, { alumnoId: 'asc' }],
    });
    return filas.map((b) => this.conPromedio(b));
  }

  /**
   * El alumno de una cuenta ALUMNO. Abre su propia boleta **en todos los niveles** (decisión de Adam, tarjeta del
   * 05-12-2026 19:59 UTC): la versión que se le pinta por nivel y grado (`presentacionDeBoleta`) es cosa de la
   * pantalla; aquí solo se comprueba que la cuenta esté ligada a una ficha activa de este plantel. Una cuenta sin
   * ficha ligada no entra.
   */
  private async alumnoQueVeSuBoleta(tenantId: string, quien: UsuarioActual): Promise<string> {
    if (!quien.alumnoId) {
      throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    }
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: quien.alumnoId, tenantId, activo: true },
      select: { id: true },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    return alumno.id;
  }

  /**
   * S3-ACADEMICO — el promedio se calcula del snapshot al leer, no se guarda.
   *
   * No hay columna donde ponerlo y meterlo dentro del `snapshot` lo rompería:
   * el arreglo lo lee `apps/web` como lista de materias. Derivarlo aquí lo
   * mantiene siempre igual al contenido de la boleta.
   */
  private conPromedio<T extends { snapshot: unknown }>(boleta: T) {
    const entradas = Array.isArray(boleta.snapshot)
      ? (boleta.snapshot as { valor: number }[]).filter((e) => Number.isFinite(e?.valor))
      : [];
    const promedio = promedioDePeriodo(entradas);
    return {
      ...boleta,
      promedio,
      materias: entradas.length,
      aprobado: promedio === null ? null : esAprobatoria(promedio),
    };
  }

  /**
   * Congela calificaciones del periodo en Boleta.snapshot y marca publicada.
   * No afirma certificación ni formato oficial SEP.
   *
   * S3-ACADEMICO — la boleta ya sabe de qué periodo es (`periodoId`) y su
   * promedio se deriva de las calificaciones capturadas en vez de teclearse.
   * `snapshot` sigue siendo un arreglo con la misma forma, porque
   * `apps/web/.../escala.ts` hace `Array.isArray(snapshot)` y convertirlo en
   * objeto dejaría las boletas en blanco en las pantallas vivas.
   */
  async publicarBoleta(tenantId: string, cicloId: string, periodo: string, quien: UsuarioActual) {
    if (!ROLES_PUBLICAR.has(quien.rol)) {
      throw new ForbiddenException('Solo dirección o administración puede publicar boletas');
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: { id: cicloId, tenantId },
    });
    if (!ciclo) throw new NotFoundException('Ciclo escolar no encontrado');

    // S3-ACADEMICO — si el ciclo ya tiene catálogo, publicar contra una cadena
    // que no está en él volvería a crear un periodo fantasma.
    const enCatalogo = await this.prisma.periodoEvaluacion.count({ where: { tenantId, cicloId } });
    const periodoEval = await this.periodos.porNombre(tenantId, cicloId, periodo);
    if (enCatalogo > 0 && !periodoEval) {
      throw new BadRequestException({
        error: 'PERIODO_DESCONOCIDO',
        message: `«${periodo}» no está en el catálogo del ciclo. Dalo de alta antes de publicar boletas.`,
      });
    }

    // Dirección con nivel o carrera: publica solo las boletas de lo suyo, no las de todo el plantel.
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, grupo: { cicloId }, ...(alcance.tipo !== 'TODO' ? dondeAlumno(alcance) : {}) },
      select: { id: true },
    });

    const ahora = new Date();
    const publicadas = [];

    for (const alumno of alumnos) {
      const califs = await this.prisma.calificacion.findMany({
        where: { tenantId, alumnoId: alumno.id, periodo },
        include: { curso: true },
      });

      const snapshot = armarSnapshot(
        califs.map((c) => ({
          cursoId: c.cursoId,
          cursoNombre: c.curso.nombre,
          valor: c.valor,
          comentario: c.comentario,
        })),
      ) as unknown as Prisma.InputJsonValue;

      const boleta = await this.prisma.boleta.upsert({
        where: {
          alumnoId_cicloId_periodo: {
            alumnoId: alumno.id,
            cicloId,
            periodo,
          },
        },
        update: {
          publicada: true,
          publicadaEn: ahora,
          snapshot,
          ...(periodoEval ? { periodoId: periodoEval.id } : {}), // S3-ACADEMICO
        },
        create: {
          tenantId,
          alumnoId: alumno.id,
          cicloId,
          periodo,
          periodoId: periodoEval?.id ?? null, // S3-ACADEMICO
          publicada: true,
          publicadaEn: ahora,
          snapshot,
        },
        include: {
          alumno: ALUMNO_DE_BOLETA,
        },
      });
      // S3-ACADEMICO — el promedio se deriva, no se guarda: no hay columna
      // para él y duplicarlo en el snapshot lo dejaría desincronizado en
      // cuanto alguien recapturara.
      publicadas.push({
        ...boleta,
        promedio: promedioDePeriodo(califs.map((c) => ({ valor: c.valor }))),
        materias: califs.length,
      });
    }

    // A-01 — la boleta ya se puede abrir: un aviso BOLETA por tutor y alumno.
    // Una boleta sin una sola materia capturada está vacía; avisar «ya está tu
    // boleta» de algo que no tiene nada que leer sería mentirle a la familia.
    await this.avisosAcademicos?.boletasPublicadas(
      tenantId,
      publicadas
        .filter((b) => b.materias > 0)
        .map((b) => ({ id: b.id, alumnoId: b.alumnoId, periodo: b.periodo })),
    );

    const promedios = publicadas
      .map((b) => b.promedio)
      .filter((p): p is number => p !== null);

    return {
      periodo,
      cicloId,
      periodoId: periodoEval?.id ?? null,
      total: publicadas.length,
      promedioDelGrupo: promedioDePeriodo(promedios.map((valor) => ({ valor }))),
      boletas: publicadas,
    };
  }

  /**
   * S3-ACADEMICO — promedio por periodo y calificación final del ciclo,
   * derivados. Pasa por el mismo filtro de lectura que todo lo demás: un
   * tutor solo los ve de sus hijos.
   */
  async promediosDeAlumno(
    tenantId: string,
    cicloId: string,
    alumnoId: string,
    quien: UsuarioActual,
  ) {
    await this.exigirLecturaAlumno(tenantId, alumnoId, quien);
    return this.periodos.promediosDeAlumno(tenantId, cicloId, alumnoId);
  }

  private async exigirLecturaAlumno(
    tenantId: string,
    alumnoId: string,
    quien: UsuarioActual,
  ) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { id: true, grupoId: true, nivel: true, grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');

    if (quien.rol === 'TUTOR') {
      const ids = await this.idsAlumnosDelTutor(quien.id);
      if (!ids.includes(alumnoId)) {
        throw new ForbiddenException('Solo puedes ver calificaciones de tus hijos');
      }
      return;
    }

    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (!alumno.grupoId || !grupoIds.includes(alumno.grupoId)) {
        throw new ForbiddenException('No puedes ver calificaciones de ese alumno');
      }
      return;
    }

    if (!ROLES_STAFF.has(quien.rol)) {
      throw new ForbiddenException('Sin permiso para ver calificaciones');
    }
    // Dirección con nivel o carrera: solo las calificaciones de sus alumnos.
    exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);
  }

  private async idsAlumnosDelTutor(usuarioId: string): Promise<string[]> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { tutorId: true },
    });
    if (!usuario?.tutorId) return [];

    const relaciones = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId: usuario.tutorId },
      select: { alumnoId: true },
    });
    return relaciones.map((r) => r.alumnoId);
  }
}
