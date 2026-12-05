import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import type { Nivel } from './dto/padron.dto';
import { alcanceParaListar, dondeGrupo, exigirCursoIdEnAlcance } from './alcance-direccion';
import { DocentesService } from './docentes.service';
import { claveDeMateria, derivarCatalogoDeMaterias } from './dominio/lms';

// S3-ACADEMICO
const ROLES_GESTION = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

/**
 * El catálogo de materias del plantel.
 *
 * `Curso` era «grupo + nombre en texto libre»: «Matemáticas» de 3.ºA y
 * «Matemáticas» de 3.ºB eran dos cadenas sin relación, así que no había forma
 * de decir «promedio de matemáticas del plantel» ni de que un maestro viera
 * sus cinco grupos de la misma materia.
 *
 * `Curso.nombre` NO se toca nunca: el texto libre se queda como estaba y lo
 * único que se escribe es `Curso.materiaId`. Eso hace la derivación reversible
 * (basta poner el `materiaId` en null) y comprobable (siempre se puede
 * recalcular el catálogo desde los nombres y comparar).
 */
@Injectable()
export class MateriasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
  ) {}

  async listar(
    tenantId: string,
    opciones: { soloActivas?: boolean; quien?: UsuarioActual } = {},
  ) {
    let cursoIdsDocente: string[] | undefined;
    if (opciones.quien?.rol === 'DOCENTE') {
      cursoIdsDocente = await this.docentes.cursoIdsVigentes(tenantId, opciones.quien.id);
      if (cursoIdsDocente.length === 0) {
        return { materias: [], cursosSinMateria: 0 };
      }
    }

    const materias = await this.prisma.materia.findMany({
      where: { tenantId, ...(opciones.soloActivas ? { activa: true } : {}) },
      include: {
        _count: { select: { cursos: true } },
        cursos: {
          where: cursoIdsDocente ? { id: { in: cursoIdsDocente } } : undefined,
          select: { id: true, nombre: true, grupo: { select: { id: true, nombre: true, nivel: true } } },
          orderBy: { nombre: 'asc' },
        },
      },
      orderBy: { nombre: 'asc' },
    });

    const filtradas = cursoIdsDocente
      ? materias.filter((m) => m.cursos.length > 0)
      : materias;

    const sinMateria = cursoIdsDocente
      ? await this.prisma.curso.count({
          where: { tenantId, materiaId: null, id: { in: cursoIdsDocente } },
        })
      : await this.prisma.curso.count({ where: { tenantId, materiaId: null } });
    return { materias: filtradas, cursosSinMateria: sinMateria };
  }

  async crear(
    tenantId: string,
    quien: UsuarioActual,
    datos: { nombre: string; clave?: string; nivel?: Nivel },
  ) {
    this.exigirGestion(quien);
    const nombre = datos.nombre.trim().replace(/\s+/g, ' ');
    const choque = await this.buscarPorClaveNormalizada(tenantId, nombre);
    if (choque) {
      throw new ConflictException(
        `Ya existe «${choque.nombre}» en el catálogo; «${nombre}» es la misma materia escrita distinto.`,
      );
    }
    return this.prisma.materia.create({
      data: { tenantId, nombre, clave: datos.clave, nivel: datos.nivel },
    });
  }

  async actualizar(
    tenantId: string,
    materiaId: string,
    quien: UsuarioActual,
    datos: { nombre?: string; clave?: string; nivel?: Nivel; activa?: boolean },
  ) {
    this.exigirGestion(quien);
    const materia = await this.exigirMateria(tenantId, materiaId);
    if (datos.nombre && datos.nombre !== materia.nombre) {
      const choque = await this.buscarPorClaveNormalizada(tenantId, datos.nombre);
      if (choque && choque.id !== materiaId) {
        throw new ConflictException(`Ya existe «${choque.nombre}» en el catálogo.`);
      }
    }
    return this.prisma.materia.update({
      where: { id: materiaId },
      data: {
        ...(datos.nombre ? { nombre: datos.nombre.trim().replace(/\s+/g, ' ') } : {}),
        ...(datos.clave !== undefined ? { clave: datos.clave } : {}),
        ...(datos.nivel !== undefined ? { nivel: datos.nivel } : {}),
        ...(datos.activa !== undefined ? { activa: datos.activa } : {}),
      },
    });
  }

  /** Enlaza (o desenlaza, con `null`) un curso concreto con una materia. */
  async enlazarCurso(
    tenantId: string,
    cursoId: string,
    quien: UsuarioActual,
    materiaId: string | null,
  ) {
    this.exigirGestion(quien);
    const curso = await this.prisma.curso.findFirst({ where: { id: cursoId, tenantId } });
    if (!curso) throw new NotFoundException('Curso no encontrado');
    await exigirCursoIdEnAlcance(this.prisma, tenantId, quien, cursoId);
    if (materiaId) await this.exigirMateria(tenantId, materiaId);

    return this.prisma.curso.update({
      where: { id: cursoId },
      data: { materiaId },
      include: { materia: true, grupo: { select: { id: true, nombre: true, nivel: true } } },
    });
  }

  // ── Derivación desde los nombres que ya existen ─────────────────────────

  /** Qué catálogo saldría de los cursos de hoy. No escribe nada. */
  async vistaPreviaDerivacion(tenantId: string) {
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId },
      select: { id: true, nombre: true, materiaId: true },
      orderBy: { nombre: 'asc' },
    });
    const catalogo = derivarCatalogoDeMaterias(cursos);
    const existentes = await this.prisma.materia.findMany({ where: { tenantId } });
    const clavesExistentes = new Map(existentes.map((m) => [claveDeMateria(m.nombre), m]));

    return {
      cursosLeidos: cursos.length,
      cursosYaEnlazados: cursos.filter((c) => c.materiaId).length,
      materiasQueSaldrian: catalogo.materias.length,
      materias: catalogo.materias.map((m) => ({
        nombre: m.nombre,
        clave: m.clave,
        cursos: m.cursoIds.length,
        variantes: m.variantes,
        yaExiste: clavesExistentes.has(m.clave),
      })),
      cursosSinNombre: catalogo.cursosSinNombre,
      /**
       * Las que probablemente son la misma materia escrita de dos formas. NO
       * se fusionan: decidir que «Matemáticas 1o» es «Matemáticas» es del
       * colegio, no de un script que corre de madrugada.
       */
      sospechosas: catalogo.sospechosas,
      criterio:
        'Se agrupa por nombre plegando mayúsculas, acentos, puntuación y espacios. Los numerales y romanos NO se pliegan: «Matemáticas II» es otra materia en el mapa curricular.',
    };
  }

  /**
   * Crea el catálogo y enlaza `Curso.materiaId`. Nunca toca `Curso.nombre`.
   */
  async derivarDeCursos(
    tenantId: string,
    quien: UsuarioActual,
    opciones: { soloFaltantes?: boolean } = {},
  ) {
    this.exigirGestion(quien);
    const previa = await this.vistaPreviaDerivacion(tenantId);
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId },
      select: { id: true, nombre: true, materiaId: true, grupo: { select: { nivel: true } } },
    });
    const catalogo = derivarCatalogoDeMaterias(cursos);

    let creadas = 0;
    let reutilizadas = 0;
    let enlazados = 0;

    for (const materia of catalogo.materias) {
      let fila = await this.buscarPorClaveNormalizada(tenantId, materia.nombre);
      if (fila) {
        reutilizadas += 1;
      } else {
        // El nivel solo se pone si TODOS los cursos de esa materia están en el
        // mismo: «Matemáticas» vive en primaria y en secundaria, y marcarla de
        // uno la escondería del otro.
        const niveles = new Set(
          cursos
            .filter((c) => materia.cursoIds.includes(c.id))
            .map((c) => c.grupo?.nivel)
            .filter(Boolean),
        );
        fila = await this.prisma.materia.create({
          data: {
            tenantId,
            nombre: materia.nombre,
            nivel: niveles.size === 1 ? ([...niveles][0] as never) : null,
          },
        });
        creadas += 1;
      }

      const { count } = await this.prisma.curso.updateMany({
        where: {
          tenantId,
          id: { in: materia.cursoIds },
          ...(opciones.soloFaltantes === false ? {} : { materiaId: null }),
        },
        data: { materiaId: fila.id },
      });
      enlazados += count;
    }

    const sinEnlazar = await this.prisma.curso.count({ where: { tenantId, materiaId: null } });
    return {
      criterio: previa.criterio,
      cursosLeidos: cursos.length,
      materiasCreadas: creadas,
      materiasReutilizadas: reutilizadas,
      materiasEnCatalogo: creadas + reutilizadas,
      cursosEnlazados: enlazados,
      cursosSinMateria: sinEnlazar,
      cursosSinNombre: catalogo.cursosSinNombre,
      sospechosas: previa.sospechosas,
      reversible:
        'Curso.nombre no se tocó. POST .../materias/derivar-de-cursos/deshacer desenlaza y borra las materias que queden sin cursos.',
    };
  }

  async deshacerDerivacion(tenantId: string, quien: UsuarioActual) {
    this.exigirGestion(quien);
    const { count: desenlazados } = await this.prisma.curso.updateMany({
      where: { tenantId, materiaId: { not: null } },
      data: { materiaId: null },
    });
    const { count: borradas } = await this.prisma.materia.deleteMany({
      where: { tenantId, cursos: { none: {} } },
    });
    return { cursosDesenlazados: desenlazados, materiasBorradas: borradas };
  }

  // ── Lectura transversal, que es para lo que existe el catálogo ──────────

  /**
   * «Promedio de matemáticas del plantel», que antes no se podía preguntar. Una dirección con nivel o carrera
   * lo recibe calculado solo con los cursos de sus grupos (`recortado: true`): el promedio del plantel entero
   * mezclaría las calificaciones de otros niveles (decisión a, 05-12-2026). Sin nivel ni carrera, 403.
   */
  async promedioDelPlantel(
    tenantId: string,
    materiaId: string,
    periodo?: string,
    quien?: UsuarioActual,
  ) {
    const materia = await this.exigirMateria(tenantId, materiaId);
    const alcance = quien ? await alcanceParaListar(this.prisma, tenantId, quien) : { tipo: 'TODO' as const };
    const recortado = alcance.tipo !== 'TODO';
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, materiaId, ...(recortado ? { grupo: dondeGrupo(alcance) } : {}) },
      select: { id: true, nombre: true, grupo: { select: { id: true, nombre: true } } },
    });
    if (cursos.length === 0) {
      return { materia, cursos: 0, calificaciones: 0, promedio: null, porGrupo: [], recortado };
    }

    const califs = await this.prisma.calificacion.findMany({
      where: {
        tenantId,
        cursoId: { in: cursos.map((c) => c.id) },
        ...(periodo ? { periodo } : {}),
      },
      select: { valor: true, cursoId: true },
    });

    const media = (xs: number[]) =>
      xs.length === 0 ? null : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;

    const porCurso = new Map<string, number[]>();
    for (const c of califs) {
      porCurso.set(c.cursoId, [...(porCurso.get(c.cursoId) ?? []), c.valor]);
    }

    return {
      materia: { id: materia.id, nombre: materia.nombre },
      periodo: periodo ?? null,
      recortado,
      cursos: cursos.length,
      calificaciones: califs.length,
      promedio: media(califs.map((c) => c.valor)),
      porGrupo: cursos.map((c) => ({
        cursoId: c.id,
        cursoNombre: c.nombre,
        grupo: c.grupo?.nombre ?? null,
        calificaciones: porCurso.get(c.id)?.length ?? 0,
        promedio: media(porCurso.get(c.id) ?? []),
      })),
    };
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  /**
   * `@@unique([tenantId, nombre])` distingue mayúsculas y acentos, así que la
   * base dejaría convivir «Matemáticas» y «matematicas». Aquí se compara por
   * la clave plegada para que el catálogo no se llene de gemelas.
   */
  private async buscarPorClaveNormalizada(tenantId: string, nombre: string) {
    const clave = claveDeMateria(nombre);
    if (clave === '') throw new BadRequestException('El nombre de la materia está vacío.');
    const todas = await this.prisma.materia.findMany({ where: { tenantId } });
    return todas.find((m) => claveDeMateria(m.nombre) === clave) ?? null;
  }

  private exigirGestion(quien: UsuarioActual) {
    if (!ROLES_GESTION.has(quien.rol)) {
      throw new ForbiddenException(
        'El catálogo de materias lo administra dirección o administración.',
      );
    }
  }

  private async exigirMateria(tenantId: string, materiaId: string) {
    const materia = await this.prisma.materia.findFirst({ where: { id: materiaId, tenantId } });
    if (!materia) throw new NotFoundException('Materia no encontrada');
    return materia;
  }
}
