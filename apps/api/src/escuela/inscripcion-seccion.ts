import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Bloque 3 (07-12-2026) — inscripción por sección.
 *
 * «Alumnos del curso» y «cursos del alumno» se leen de `InscripcionSeccion`, no de `Alumno.grupoId`. En las escuelas
 * de grupo fijo (K-12) la regla de grupo fijo mantiene la tabla al día: estar en un grupo es estar inscrito en todas
 * sus clases. Así las listas dan exactamente lo mismo que antes, y una sección abierta (sin grupo, de bachillerato o
 * universidad) puede tener alumnos de varios grupos sin tocar ninguna consulta.
 */

type Db = Prisma.TransactionClient | PrismaClient;

/** `where` de Alumno: inscritos hoy en el curso. */
export function inscritosEn(cursoId: string): Prisma.AlumnoWhereInput {
  return { inscripcionesSeccion: { some: { cursoId, estado: 'INSCRITO' } } };
}

/** `where` de Alumno: inscritos hoy en alguno de los cursos. */
export function inscritosEnAlguno(cursoIds: string[]): Prisma.AlumnoWhereInput {
  return { inscripcionesSeccion: { some: { cursoId: { in: cursoIds }, estado: 'INSCRITO' } } };
}

/** `where` de Curso: las clases en las que está inscrito hoy el alumno. */
export function cursosDe(alumnoId: string): Prisma.CursoWhereInput {
  return { inscripciones: { some: { alumnoId, estado: 'INSCRITO' } } };
}

/** `where` de Curso: las clases en las que está inscrito hoy alguno de los alumnos (los hijos de un tutor). */
export function cursosDeAlguno(alumnoIds: string[]): Prisma.CursoWhereInput {
  return { inscripciones: { some: { alumnoId: { in: alumnoIds }, estado: 'INSCRITO' } } };
}

/** Ids de los cursos donde están inscritos hoy los alumnos. */
export async function cursoIdsDe(db: Db, tenantId: string, alumnoIds: string[]): Promise<string[]> {
  if (!alumnoIds.length) return [];
  const filas = await db.inscripcionSeccion.findMany({
    where: { tenantId, alumnoId: { in: alumnoIds }, estado: 'INSCRITO' },
    select: { cursoId: true },
  });
  return [...new Set(filas.map((f) => f.cursoId))];
}

/** Pares alumno → cursos (inscritos hoy), para repartir tareas por hijo en avisos y resúmenes. */
export async function cursosPorAlumno(db: Db, tenantId: string, alumnoIds: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (!alumnoIds.length) return mapa;
  const filas = await db.inscripcionSeccion.findMany({
    where: { tenantId, alumnoId: { in: alumnoIds }, estado: 'INSCRITO' },
    select: { alumnoId: true, cursoId: true },
  });
  for (const f of filas) mapa.set(f.alumnoId, [...(mapa.get(f.alumnoId) ?? []), f.cursoId]);
  return mapa;
}

/**
 * Regla de grupo fijo, idempotente: deja las inscripciones de origen GRUPO de cada alumno iguales a las clases de su
 * grupo. Alumno activo con grupo → inscrito en cada curso no cancelado del grupo; las clases de su grupo anterior pasan
 * a BAJA (la fila se queda: es la historia). Alumno inactivo → todas sus inscripciones vigentes pasan a BAJA, también
 * las que no son de grupo. Lo que inscribió control escolar o el alumno mismo no se toca mientras siga activo.
 * Va dentro de la transacción de quien cambia al alumno o al curso.
 */
export async function aplicarGrupoFijo(
  tx: Db,
  tenantId: string,
  alumnoIds: string[],
  ahora = new Date(),
): Promise<{ altas: number; bajas: number }> {
  if (!alumnoIds.length) return { altas: 0, bajas: 0 };
  const alumnos = await tx.alumno.findMany({
    where: { tenantId, id: { in: alumnoIds } },
    select: { id: true, activo: true, grupoId: true },
  });
  const grupoIds = [...new Set(alumnos.map((a) => a.grupoId).filter((g): g is string => !!g))];
  const cursos = grupoIds.length
    ? await tx.curso.findMany({
        where: { tenantId, grupoId: { in: grupoIds }, estado: { not: 'CANCELADA' } },
        select: { id: true, grupoId: true },
      })
    : [];
  const cursosDelGrupo = new Map<string, string[]>();
  for (const c of cursos) if (c.grupoId) cursosDelGrupo.set(c.grupoId, [...(cursosDelGrupo.get(c.grupoId) ?? []), c.id]);
  const existentes = await tx.inscripcionSeccion.findMany({
    where: { tenantId, alumnoId: { in: alumnos.map((a) => a.id) } },
    select: { id: true, alumnoId: true, cursoId: true, origen: true, estado: true },
  });

  const darDeBaja: string[] = [];
  const reactivar: string[] = [];
  const nuevas: Prisma.InscripcionSeccionCreateManyInput[] = [];
  for (const a of alumnos) {
    const deseados = new Set(a.activo && a.grupoId ? (cursosDelGrupo.get(a.grupoId) ?? []) : []);
    const suyas = existentes.filter((e) => e.alumnoId === a.id);
    for (const e of suyas) {
      if (e.estado === 'BAJA' || deseados.has(e.cursoId)) continue;
      // Fuera del grupo: cae lo que la regla puso. Si el alumno se fue de la escuela, cae todo.
      if (e.origen === 'GRUPO' || !a.activo) darDeBaja.push(e.id);
    }
    for (const cursoId of deseados) {
      const e = suyas.find((x) => x.cursoId === cursoId);
      if (!e) nuevas.push({ tenantId, alumnoId: a.id, cursoId, origen: 'GRUPO', estado: 'INSCRITO', inscritoEn: ahora });
      else if (e.estado !== 'INSCRITO') reactivar.push(e.id);
    }
  }
  if (darDeBaja.length) {
    await tx.inscripcionSeccion.updateMany({
      where: { id: { in: darDeBaja } },
      data: { estado: 'BAJA', bajaEn: ahora },
    });
  }
  if (reactivar.length) {
    await tx.inscripcionSeccion.updateMany({
      where: { id: { in: reactivar } },
      data: { estado: 'INSCRITO', origen: 'GRUPO', bajaEn: null, inscritoEn: ahora },
    });
  }
  if (nuevas.length) await tx.inscripcionSeccion.createMany({ data: nuevas, skipDuplicates: true });
  return { altas: nuevas.length + reactivar.length, bajas: darDeBaja.length };
}

/** Un curso nuevo (o que vuelve a su grupo) inscribe a todo el grupo activo. */
export async function inscribirGrupoEnCurso(tx: Db, tenantId: string, cursoId: string, ahora = new Date()) {
  const curso = await tx.curso.findFirst({ where: { id: cursoId, tenantId }, select: { grupoId: true } });
  if (!curso?.grupoId) return { altas: 0, bajas: 0 };
  const alumnos = await tx.alumno.findMany({
    where: { tenantId, grupoId: curso.grupoId, activo: true },
    select: { id: true },
  });
  return aplicarGrupoFijo(
    tx,
    tenantId,
    alumnos.map((a) => a.id),
    ahora,
  );
}
