import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Lo que dice «a esta hora» para una fila con `desde` y `hasta` (mismo criterio que `DocentesService`). */
const vigente = (ahora: Date) => ({
  desde: { lte: ahora },
  OR: [{ hasta: null }, { hasta: { gt: ahora } }],
});

/** Parte una lista larga para no pasarle a Postgres miles de parámetros en un solo `IN`. */
export function entrozos<T>(lista: readonly T[], tamano = 2000): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano));
  return salida;
}

export interface ParDocenteGrupo {
  docenteId: string;
  grupoId: string;
}

/**
 * Quién atiende a quién: la regla de «el maestro y la familia se pueden escribir» y la de «el maestro puede mandar
 * a este grupo o curso», contra la base. Un maestro **atiende** un grupo si da hoy algún curso de él o es su
 * titular vigente (en el ciclo vigente). Es la misma definición que `DocentesService.grupoIdsQueDa` más
 * `grupoIdsDeAlcance(['TITULAR_GRUPO'])`, escrita en las dos direcciones (de maestro a grupos y de grupos a
 * maestros) para que la lista de contactos de la familia y la de las maestras no se contradigan.
 *
 * Todas las consultas llevan `tenantId`: un id de otro colegio no encuentra nada.
 */
@Injectable()
export class VinculosMensajeriaService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Los pares (maestro, grupo) vigentes, filtrados por maestros o por grupos. Sin ninguno de los dos filtros no
   * devuelve nada: nunca se lee el colegio entero por descuido.
   */
  async paresDocenteGrupo(
    tenantId: string,
    filtro: { docenteIds?: readonly string[]; grupoIds?: readonly string[] },
    ahora: Date = new Date(),
  ): Promise<ParDocenteGrupo[]> {
    const docenteIds = filtro.docenteIds ? [...new Set(filtro.docenteIds)] : undefined;
    const grupoIds = filtro.grupoIds ? [...new Set(filtro.grupoIds)] : undefined;
    if (!docenteIds && !grupoIds) return [];
    if ((docenteIds && docenteIds.length === 0) || (grupoIds && grupoIds.length === 0)) return [];

    const pares = new Map<string, ParDocenteGrupo>();
    const poner = (docenteId: string, grupoId: string) => pares.set(`${docenteId}|${grupoId}`, { docenteId, grupoId });

    // 1) Quien da un curso donde está inscrito algún alumno del grupo (bloque 3: la inscripción, no solo el grupo
    //    del curso; en grupo fijo es lo mismo).
    if (grupoIds) {
      const cursos = await this.prisma.curso.findMany({
        where: {
          tenantId,
          OR: [
            { grupoId: { in: grupoIds } },
            { inscripciones: { some: { estado: 'INSCRITO', alumno: { activo: true, grupoId: { in: grupoIds } } } } },
          ],
        },
        select: { id: true },
      });
      const gruposDeCurso = await this.gruposDeCursos(tenantId, cursos.map((c) => c.id));
      const filas = gruposDeCurso.size
        ? await this.prisma.docenteCurso.findMany({
            where: { tenantId, cursoId: { in: [...gruposDeCurso.keys()] }, ...vigente(ahora) },
            select: { usuarioId: true, cursoId: true },
          })
        : [];
      const pedidos = new Set(grupoIds);
      for (const f of filas) {
        for (const grupoId of gruposDeCurso.get(f.cursoId) ?? []) if (pedidos.has(grupoId)) poner(f.usuarioId, grupoId);
      }
    } else if (docenteIds) {
      const filas = await this.prisma.docenteCurso.findMany({
        where: { tenantId, usuarioId: { in: docenteIds }, ...vigente(ahora) },
        select: { usuarioId: true, cursoId: true },
      });
      const gruposDeCurso = await this.gruposDeCursos(tenantId, [...new Set(filas.map((f) => f.cursoId))]);
      for (const f of filas) {
        for (const grupoId of gruposDeCurso.get(f.cursoId) ?? []) poner(f.usuarioId, grupoId);
      }
    }

    // 2) Quien es titular vigente del grupo, si el grupo es del ciclo vigente.
    const titulares = await this.prisma.asignacionDeAlcance.findMany({
      where: {
        tenantId,
        papel: 'TITULAR_GRUPO',
        ...vigente(ahora),
        ...(docenteIds ? { usuarioId: { in: docenteIds } } : {}),
        grupoId: grupoIds ? { in: grupoIds } : { not: null },
      },
      select: { usuarioId: true, grupoId: true },
    });
    const gruposTitulares = [...new Set(titulares.map((t) => t.grupoId).filter((g): g is string => !!g))];
    if (gruposTitulares.length) {
      const delCicloVigente = await this.prisma.grupoEscolar.findMany({
        where: { tenantId, id: { in: gruposTitulares }, ciclo: { is: { vigente: true } } },
        select: { id: true },
      });
      const vivos = new Set(delCicloVigente.map((g) => g.id));
      for (const t of titulares) if (t.grupoId && vivos.has(t.grupoId)) poner(t.usuarioId, t.grupoId);
    }
    return [...pares.values()];
  }

  /**
   * Bloque 3: los grupos de cada curso = el grupo del curso (si tiene) más los grupos de sus inscritos activos. En una
   * escuela de grupo fijo es solo el grupo del curso; en una sección abierta, los grupos de donde vienen sus alumnos.
   */
  private async gruposDeCursos(tenantId: string, cursoIds: string[]): Promise<Map<string, Set<string>>> {
    const mapa = new Map<string, Set<string>>();
    if (!cursoIds.length) return mapa;
    const [cursos, inscritos] = await Promise.all([
      this.prisma.curso.findMany({ where: { tenantId, id: { in: cursoIds } }, select: { id: true, grupoId: true } }),
      this.prisma.inscripcionSeccion.findMany({
        where: { tenantId, cursoId: { in: cursoIds }, estado: 'INSCRITO', alumno: { activo: true, grupoId: { not: null } } },
        select: { cursoId: true, alumno: { select: { grupoId: true } } },
        distinct: ['cursoId', 'alumnoId'],
      }),
    ]);
    const poner = (cursoId: string, grupoId: string | null) => {
      if (!grupoId) return;
      mapa.set(cursoId, (mapa.get(cursoId) ?? new Set()).add(grupoId));
    };
    for (const c of cursos) poner(c.id, c.grupoId);
    for (const i of inscritos) poner(i.cursoId, i.alumno.grupoId);
    return mapa;
  }

  /** Los grupos que atiende este maestro hoy. */
  async gruposQueAtiende(tenantId: string, docenteId: string, ahora: Date = new Date()): Promise<string[]> {
    const pares = await this.paresDocenteGrupo(tenantId, { docenteIds: [docenteId] }, ahora);
    return [...new Set(pares.map((p) => p.grupoId))];
  }

  /** Los cursos que da este maestro hoy (para mandar un comunicado a un curso). */
  async cursosQueDa(tenantId: string, docenteId: string, ahora: Date = new Date()): Promise<string[]> {
    const filas = await this.prisma.docenteCurso.findMany({
      where: { tenantId, usuarioId: docenteId, ...vigente(ahora) },
      select: { cursoId: true },
    });
    return [...new Set(filas.map((f) => f.cursoId))];
  }

  /**
   * Los alumnos activos de una familia, con el grupo en que están: lo que `puedenConversar` compara con los
   * grupos del maestro. Los vínculos se leen por el tutor del colegio: un tutor ajeno no devuelve nada.
   */
  async alumnosDeLaFamilia(
    tenantId: string,
    tutorId: string,
  ): Promise<Array<{ id: string; nombre: string; parentesco: string; grupoId: string | null; nivel: string }>> {
    const tutor = await this.prisma.tutor.findFirst({ where: { id: tutorId, tenantId }, select: { id: true } });
    if (!tutor) return [];
    const relaciones = await this.prisma.relacionTutorAlumno.findMany({
      where: { tutorId: tutor.id },
      select: { alumnoId: true, parentesco: true },
    });
    if (relaciones.length === 0) return [];
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, id: { in: relaciones.map((r) => r.alumnoId) } },
      select: { id: true, grupoId: true, nivel: true, persona: { select: { nombre: true } } },
    });
    const parentesco = new Map(relaciones.map((r) => [r.alumnoId, r.parentesco]));
    return alumnos.map((a) => ({
      id: a.id,
      nombre: a.persona.nombre,
      parentesco: parentesco.get(a.id) ?? 'Tutor',
      grupoId: a.grupoId,
      nivel: a.nivel,
    }));
  }
}
