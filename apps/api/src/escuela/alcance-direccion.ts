import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  alcanceDeDireccion,
  alumnoEnAlcance,
  direccionConAlcance,
  grupoEnAlcance,
  MENSAJE_CUENTA_DE_TODO_EL_PLANTEL,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  type AlcanceDireccion,
} from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';

/**
 * Decisión de Adam, 05-12-2026 (a): cada DIRECTOR ve solo su nivel o su
 * carrera; rectoría y administración ven todo.
 *
 * La parte pura (quién se recorta, qué cae dentro) vive en
 * `@escuela/dominio/alcance-direccion`. Aquí está lo que toca la base: leer las
 * asignaciones vigentes de la cuenta y traducir el alcance a `where` de Prisma
 * y a 403. Son funciones y no un servicio con inyección para que los servicios
 * que ya tienen `PrismaService` lo usen sin cambiar su constructor.
 *
 * Se llama SOLO donde antes había un `ROLES_PLANTEL.has(rol) → todo`. Quien no
 * es una DIRECTOR de verdad (administración, rectoría, los papeles que entran
 * «como» dirección) recibe `TODO` sin tocar la base.
 */

/** Lo único que se necesita de Prisma: así las pruebas arman un mock chico. */
export interface PrismaAlcances {
  asignacionDeAlcance: {
    findMany(args: Prisma.AsignacionDeAlcanceFindManyArgs): Promise<
      Array<{ papel: string; nivel: string | null; programaId: string | null }>
    >;
  };
}

/** El alcance de quien pide. Una sola consulta indexada, y solo si es dirección. */
export async function alcanceDeLaDireccion(
  prisma: PrismaAlcances,
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  ahora: Date = new Date(),
): Promise<AlcanceDireccion> {
  if (!direccionConAlcance(quien)) return { tipo: 'TODO' };
  const filas = await prisma.asignacionDeAlcance.findMany({
    where: {
      tenantId,
      usuarioId: quien.id,
      papel: { in: ['COORDINADOR_NIVEL', 'COORDINADOR_PROGRAMA'] },
      desde: { lte: ahora },
      OR: [{ hasta: null }, { hasta: { gt: ahora } }],
    },
    select: { papel: true, nivel: true, programaId: true },
  });
  return alcanceDeDireccion(quien, filas);
}

/**
 * Para listados: como `alcanceDeLaDireccion`, pero una dirección sin nivel ni
 * carrera recibe el 403 que dice qué hacer, no una lista vacía que parecería
 * «no hay alumnos».
 */
export async function alcanceParaListar(
  prisma: PrismaAlcances,
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
): Promise<AlcanceDireccion> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
  return alcance;
}

/** `where` de alumnos dentro del alcance. `{}` si no hay recorte. */
export function dondeAlumno(alcance: AlcanceDireccion): Prisma.AlumnoWhereInput {
  if (alcance.tipo === 'TODO') return {};
  if (alcance.tipo === 'SIN_ASIGNAR') return { id: { in: [] } };
  const o: Prisma.AlumnoWhereInput[] = [];
  if (alcance.niveles.length) o.push({ nivel: { in: alcance.niveles } });
  if (alcance.programaIds.length) {
    o.push({ grupo: { is: { programaId: { in: alcance.programaIds } } } });
    // Bloque 5: el universitario de oferta libre no tiene grupo; su carrera sale de su plan de estudios.
    o.push({ planEstudios: { is: { programaId: { in: alcance.programaIds } } } });
  }
  return { OR: o };
}

/** `where` de grupos dentro del alcance. `{}` si no hay recorte. */
export function dondeGrupo(alcance: AlcanceDireccion): Prisma.GrupoEscolarWhereInput {
  if (alcance.tipo === 'TODO') return {};
  if (alcance.tipo === 'SIN_ASIGNAR') return { id: { in: [] } };
  const o: Prisma.GrupoEscolarWhereInput[] = [];
  if (alcance.niveles.length) o.push({ nivel: { in: alcance.niveles } });
  if (alcance.programaIds.length) o.push({ programaId: { in: alcance.programaIds } });
  return { OR: o };
}

/** La forma mínima de un alumno para decidir: su nivel y la carrera de su grupo. */
export interface AlumnoParaAlcance {
  nivel: string;
  grupo?: { programaId?: string | null } | null;
  /** Bloque 5: la carrera del universitario sin grupo. */
  planEstudios?: { programaId?: string | null } | null;
}

/** El 403 de un dato fuera de alcance: distingue «sin asignar» de «de otro nivel». */
export function negarFueraDeAlcance(alcance: AlcanceDireccion): never {
  throw new ForbiddenException(
    alcance.tipo === 'SIN_ASIGNAR' ? MENSAJE_DIRECCION_SIN_ALCANCE : MENSAJE_FUERA_DE_ALCANCE,
  );
}

/** ¿Cae este alumno dentro del alcance? Sin lanzar. */
export function alumnoDentro(alcance: AlcanceDireccion, alumno: AlumnoParaAlcance): boolean {
  return alumnoEnAlcance(alcance, {
    nivel: alumno.nivel,
    programaId: alumno.grupo?.programaId ?? alumno.planEstudios?.programaId ?? null,
  });
}

/** Lanza 403 si el alumno queda fuera del alcance. */
export function exigirAlumnoEnAlcance(alcance: AlcanceDireccion, alumno: AlumnoParaAlcance): void {
  if (!alumnoDentro(alcance, alumno)) negarFueraDeAlcance(alcance);
}

/** Lanza 403 si el grupo queda fuera del alcance. */
export function exigirGrupoEnAlcance(
  alcance: AlcanceDireccion,
  grupo: { nivel: string; programaId?: string | null },
): void {
  if (!grupoEnAlcance(alcance, grupo)) negarFueraDeAlcance(alcance);
}

/**
 * Para rutas con `alumnoId`: lee el nivel y la carrera del alumno y exige que
 * caigan en el alcance de quien pide. Si el alumno no existe en el plantel no
 * dice nada: el 404 es de la ruta que la llama.
 */
export async function exigirAlumnoIdEnAlcance(
  prisma: PrismaAlcances & {
    alumno: {
      findFirst(args: Prisma.AlumnoFindFirstArgs): Promise<{
        nivel: string;
        grupo?: { programaId: string | null } | null;
        planEstudios?: { programaId: string | null } | null;
      } | null>;
    };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  alumnoId: string,
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'TODO') return;
  const alumno = await prisma.alumno.findFirst({
    where: { id: alumnoId, tenantId },
    select: { nivel: true, grupo: { select: { programaId: true } }, planEstudios: { select: { programaId: true } } },
  });
  if (!alumno) return;
  exigirAlumnoEnAlcance(alcance, alumno);
}

/**
 * Para rutas con `grupoId`: el grupo tiene que caer en el alcance de quien pide.
 * Si el grupo no existe en el plantel no dice nada: el 404 es de la ruta que la llama.
 */
export async function exigirGrupoIdEnAlcance(
  prisma: PrismaAlcances & {
    grupoEscolar: {
      findFirst(args: Prisma.GrupoEscolarFindFirstArgs): Promise<{
        nivel: string;
        programaId: string | null;
      } | null>;
    };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  grupoId: string | null,
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'TODO') return;
  // Sin grupo no hay grupo que recortar: una sección abierta se recorta por su periodo y su plan en
  // `exigirCursoIdEnAlcance` (bloque 5); aquí, como un grupo que no aparece, pasa.
  if (!grupoId) return;
  const grupo = await prisma.grupoEscolar.findFirst({
    where: { id: grupoId, tenantId },
    select: { nivel: true, programaId: true },
  });
  if (!grupo) return;
  exigirGrupoEnAlcance(alcance, grupo);
}

/** Para rutas con `cursoId`: el grupo del curso tiene que caer en el alcance. */
export async function exigirCursoIdEnAlcance(
  prisma: PrismaAlcances & {
    // `unknown`: con un `select` anidado Prisma tipa el resultado por genéricos que no encajan con una forma fija.
    curso: { findFirst(args: Prisma.CursoFindFirstArgs): PromiseLike<unknown> };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  cursoId: string,
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'TODO') return;
  const curso = (await prisma.curso.findFirst({
    where: { id: cursoId, tenantId },
    select: {
      grupo: { select: { nivel: true, programaId: true } },
      periodoLectivo: { select: { nivel: true } },
      materia: { select: { enPlanes: { select: { plan: { select: { programaId: true } } } } } },
    },
  })) as {
    grupo: { nivel: string; programaId: string | null } | null;
    periodoLectivo?: { nivel: string } | null;
    materia?: { enPlanes: Array<{ plan: { programaId: string } }> } | null;
  } | null;
  if (!curso) return;
  if (curso.grupo) return exigirGrupoEnAlcance(alcance, curso.grupo);
  // Bloque 5: la sección abierta cae en el alcance por el nivel de su periodo o por cualquier carrera cuyo plan
  // lleva su materia. Una sección sin periodo ni materia (de antes) no tiene con qué recortarse: pasa.
  if (!curso.periodoLectivo && !curso.materia?.enPlanes.length) return;
  const nivel = curso.periodoLectivo?.nivel ?? 'UNIVERSIDAD';
  const programas = [...new Set((curso.materia?.enPlanes ?? []).map((m) => m.plan.programaId))];
  const dentro =
    grupoEnAlcance(alcance, { nivel, programaId: null }) ||
    programas.some((programaId) => grupoEnAlcance(alcance, { nivel, programaId }));
  if (!dentro) negarFueraDeAlcance(alcance);
}

/**
 * Para escrituras sobre una familia o sus adultos. `alMenosUno`: la familia tiene un hijo dentro del
 * alcance (basta para corregir un nombre o un vínculo). `todos`: TODOS sus hijos caen dentro; es lo que
 * se exige para tomar la cuenta de un adulto (cambiar su correo, abrirle el portal o ponerle contraseña),
 * porque ese adulto ve a todos sus hijos, también a los de otro nivel. Una familia sin hijos todavía no
 * tiene a quién proteger; una dirección sin nivel ni carrera no toca ninguna.
 */
export async function exigirFamiliaIdEnAlcance(
  prisma: PrismaAlcances & {
    alumno: { count(args: Prisma.AlumnoCountArgs): Promise<number> };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  familiaId: string,
  modo: 'alMenosUno' | 'todos' = 'alMenosUno',
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'TODO') return;
  if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
  await exigirFamiliaEnElAlcance(prisma, tenantId, alcance, familiaId, modo);
}

/** El cuerpo de `exigirFamiliaIdEnAlcance` para quien ya leyó su alcance (y no es `TODO` ni `SIN_ASIGNAR`). */
async function exigirFamiliaEnElAlcance(
  prisma: { alumno: { count(args: Prisma.AlumnoCountArgs): Promise<number> } },
  tenantId: string,
  alcance: AlcanceDireccion,
  familiaId: string,
  modo: 'alMenosUno' | 'todos',
): Promise<void> {
  const [hijos, dentro] = await Promise.all([
    prisma.alumno.count({ where: { tenantId, familiaId } }),
    prisma.alumno.count({ where: { tenantId, familiaId, AND: [dondeAlumno(alcance)] } }),
  ]);
  if (hijos === 0) return;
  if (modo === 'todos' ? dentro < hijos : dentro === 0) negarFueraDeAlcance(alcance);
}

/** Lo que hace falta saber de una cuenta de usuario para decidir si cae en el recorte de una dirección. */
export interface CuentaParaAlcance {
  id: string;
  rol: string;
  tutorId?: string | null;
  alumnoId?: string | null;
}

/**
 * Para actuar sobre una CUENTA (hoy: reenviarle la invitación). Una dirección con nivel o carrera solo toca las
 * cuentas de su recorte (decisión a, 05-12-2026):
 *
 * - **Familia (TUTOR):** todos los hijos de su familia dentro. El adulto ve a TODOS sus hijos, así que si uno
 *   es de otro nivel la cuenta es de quien ve ese nivel (misma regla que abrirle el portal o cambiarle el correo).
 * - **Alumno:** su ficha cae en el alcance.
 * - **Maestro:** da clase en algún grupo del alcance (por `DocenteCurso` vigente o por el titular del curso).
 * - **Todo lo demás** (rectoría, caja, otras direcciones, prefectura, orientación, control escolar…): son
 *   cuentas de todo el plantel y las invita administración o rectoría. Una cuenta que ni siquiera apunta a su
 *   familia o su alumno tampoco se puede demostrar de su recorte: se niega.
 *
 * Administración, rectoría y los papeles «como» dirección pasan sin tocar la base.
 */
export async function exigirCuentaEnAlcance(
  prisma: PrismaAlcances & {
    alumno: {
      count(args: Prisma.AlumnoCountArgs): Promise<number>;
      findFirst(args: Prisma.AlumnoFindFirstArgs): PromiseLike<unknown>;
    };
    tutor: { findFirst(args: Prisma.TutorFindFirstArgs): PromiseLike<unknown> };
    docenteCurso: { count(args: Prisma.DocenteCursoCountArgs): Promise<number> };
    curso: { count(args: Prisma.CursoCountArgs): Promise<number> };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  cuenta: CuentaParaAlcance,
  ahora: Date = new Date(),
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien, ahora);
  if (alcance.tipo === 'TODO') return;
  if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
  const deTodoElPlantel = (): never => {
    throw new ForbiddenException(MENSAJE_CUENTA_DE_TODO_EL_PLANTEL);
  };

  if (cuenta.rol === 'TUTOR') {
    const tutor = cuenta.tutorId
      ? ((await prisma.tutor.findFirst({
          where: { id: cuenta.tutorId, tenantId },
          select: { familiaId: true },
        })) as { familiaId: string } | null)
      : null;
    if (!tutor) return deTodoElPlantel();
    return exigirFamiliaEnElAlcance(prisma, tenantId, alcance, tutor.familiaId, 'todos');
  }

  if (cuenta.rol === 'ALUMNO') {
    const alumno = cuenta.alumnoId
      ? ((await prisma.alumno.findFirst({
          where: { id: cuenta.alumnoId, tenantId },
          select: { nivel: true, grupo: { select: { programaId: true } } },
        })) as AlumnoParaAlcance | null)
      : null;
    if (!alumno) return deTodoElPlantel();
    return exigirAlumnoEnAlcance(alcance, alumno);
  }

  if (cuenta.rol === 'DOCENTE') {
    const grupo = dondeGrupo(alcance);
    const [asignados, titulares] = await Promise.all([
      prisma.docenteCurso.count({
        where: {
          tenantId,
          usuarioId: cuenta.id,
          OR: [{ hasta: null }, { hasta: { gt: ahora } }],
          curso: { grupo },
        },
      }),
      prisma.curso.count({ where: { tenantId, docenteUsuarioId: cuenta.id, grupo } }),
    ]);
    if (asignados + titulares === 0) return deTodoElPlantel();
    return;
  }

  return deTodoElPlantel();
}

/**
 * Para escrituras en lote (pase de lista a mano): todos los alumnos pedidos
 * tienen que caer en el alcance; si uno no, no se escribe a ninguno.
 */
export async function exigirAlumnosIdsEnAlcance(
  prisma: PrismaAlcances & {
    alumno: { count(args: Prisma.AlumnoCountArgs): Promise<number> };
  },
  tenantId: string,
  quien: Pick<UsuarioActual, 'id' | 'rol' | 'rolReal'>,
  alumnoIds: readonly string[],
): Promise<void> {
  const alcance = await alcanceDeLaDireccion(prisma, tenantId, quien);
  if (alcance.tipo === 'TODO' || alumnoIds.length === 0) return;
  const unicos = [...new Set(alumnoIds)];
  const dentro = await prisma.alumno.count({
    where: { tenantId, id: { in: unicos }, ...dondeAlumno(alcance) },
  });
  if (dentro !== unicos.length) negarFueraDeAlcance(alcance);
}
