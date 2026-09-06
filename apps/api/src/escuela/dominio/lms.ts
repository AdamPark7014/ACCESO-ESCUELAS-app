/** Suma de puntos máximos de los criterios de una rúbrica. */
export function puntosMaximosRubrica(criterios: { maxPuntos: number }[]): number {
  return criterios.reduce((suma, c) => suma + (Number.isFinite(c.maxPuntos) ? c.maxPuntos : 0), 0);
}

export type VeredictoEntregaTutor =
  | { ok: true }
  | { ok: false; codigo: 'TUTOR_SIN_EXPEDIENTE' | 'ALUMNO_NO_VINCULADO' };

/**
 * Un TUTOR solo puede entregar por alumnos vinculados en RelacionTutorAlumno.
 * Otros roles no pasan por este filtro (el controller decide quién puede llamar).
 */
export function tutorPuedeEntregar(opts: {
  rol: string;
  tutorId: string | null | undefined;
  relacionExiste: boolean;
}): VeredictoEntregaTutor {
  if (opts.rol !== 'TUTOR') return { ok: true };
  if (!opts.tutorId) return { ok: false, codigo: 'TUTOR_SIN_EXPEDIENTE' };
  if (!opts.relacionExiste) return { ok: false, codigo: 'ALUMNO_NO_VINCULADO' };
  return { ok: true };
}

// ══════════════════════════════════════════════════════════════════════════
// S3-ACADEMICO — catálogo de materias y vigencia del docente.
// ══════════════════════════════════════════════════════════════════════════

// -- Vigencia de un docente en un curso ------------------------------------

export interface AsignacionDocente {
  cursoId: string;
  usuarioId: string;
  desde: Date;
  /** `null` = sigue dándolo. */
  hasta: Date | null;
}

/**
 * ¿Este adulto da este curso AHORA MISMO?
 *
 * `hasta` es exclusivo: el día que se pone es el primero en que ya no lo ve.
 * Es lo que dice el esquema («con fecha, deja de verlo ese día») y es lo que
 * hace falta para que la suplente de marzo no siga viendo el grupo en mayo.
 *
 * Con `>=` en vez de `>` el último día quedaría en tierra de nadie, y en una
 * plataforma con datos de menores la tierra de nadie siempre se resuelve a
 * favor de cerrar el acceso.
 */
export function docenteVigente(
  asignacion: Pick<AsignacionDocente, 'desde' | 'hasta'>,
  ahora: Date,
): boolean {
  const t = ahora.getTime();
  if (asignacion.desde.getTime() > t) return false;
  if (asignacion.hasta !== null && asignacion.hasta.getTime() <= t) return false;
  return true;
}

/** Los cursos que un docente da hoy. Sin repetidos. */
export function cursosVigentesDe(
  asignaciones: readonly AsignacionDocente[],
  usuarioId: string,
  ahora: Date,
): string[] {
  return [
    ...new Set(
      asignaciones
        .filter((a) => a.usuarioId === usuarioId && docenteVigente(a, ahora))
        .map((a) => a.cursoId),
    ),
  ];
}

export type VeredictoVigencia =
  | { ok: true }
  | { ok: false; codigo: 'FECHAS_INVERTIDAS'; mensaje: string };

/** `hasta` antes de `desde` es una asignación que nunca estuvo viva. */
export function validarVigencia(desde: Date, hasta: Date | null): VeredictoVigencia {
  if (hasta !== null && hasta.getTime() <= desde.getTime()) {
    return {
      ok: false,
      codigo: 'FECHAS_INVERTIDAS',
      mensaje: 'La fecha de término tiene que ser posterior a la de inicio.',
    };
  }
  return { ok: true };
}

// -- Catálogo de materias --------------------------------------------------

/**
 * Clave con la que se decide que dos nombres son la MISMA materia.
 *
 * Pliega mayúsculas, acentos, puntuación y espacios de sobra: «MATEMÁTICAS »,
 * «matematicas» y «Matemáticas» son una sola. Deliberadamente NO toca los
 * numerales ni los romanos: «Matemáticas II» de secundaria es una materia
 * distinta de «Matemáticas» de primaria en el mapa curricular de la SEP, y
 * fusionarlas en una migración automática sería inventarse el plan de estudios
 * del colegio.
 */
export function claveDeMateria(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface MateriaDerivada {
  clave: string;
  /** El nombre que se guarda: el más frecuente; a empate, el primero alfabético. */
  nombre: string;
  cursoIds: string[];
  /** Todas las grafías encontradas, para que la migración sea comprobable. */
  variantes: string[];
}

export interface ParejaSospechosa {
  claveCorta: string;
  claveLarga: string;
  nombreCorto: string;
  nombreLargo: string;
  motivo: 'UNA_ES_PREFIJO_DE_LA_OTRA';
}

export interface CatalogoDerivado {
  materias: MateriaDerivada[];
  cursosSinNombre: string[];
  /**
   * Candidatas a ser la misma materia escrita de dos formas. Se reportan y NO
   * se fusionan: decidir que «Matemáticas 1o» y «Matemáticas» son la misma es
   * una decisión del colegio, no de un script.
   */
  sospechosas: ParejaSospechosa[];
}

/**
 * Deriva el catálogo de materias de los nombres que ya tienen los cursos.
 *
 * Nunca borra ni toca `Curso.nombre`: el texto libre se conserva como la
 * versión original contra la que se puede comprobar la migración.
 */
export function derivarCatalogoDeMaterias(
  cursos: readonly { id: string; nombre: string }[],
): CatalogoDerivado {
  const porClave = new Map<string, { cursoIds: string[]; grafias: Map<string, number> }>();
  const cursosSinNombre: string[] = [];

  for (const curso of cursos) {
    const limpio = (curso.nombre ?? '').trim().replace(/\s+/g, ' ');
    const clave = claveDeMateria(limpio);
    if (clave === '') {
      cursosSinNombre.push(curso.id);
      continue;
    }
    const grupo = porClave.get(clave) ?? {
      cursoIds: [] as string[],
      grafias: new Map<string, number>(),
    };
    grupo.cursoIds.push(curso.id);
    grupo.grafias.set(limpio, (grupo.grafias.get(limpio) ?? 0) + 1);
    porClave.set(clave, grupo);
  }

  const materias: MateriaDerivada[] = [...porClave.entries()]
    .map(([clave, grupo]) => {
      const variantes = [...grupo.grafias.keys()].sort((a, b) => a.localeCompare(b, 'es'));
      const nombre = variantes.reduce((mejor, g) =>
        (grupo.grafias.get(g) ?? 0) > (grupo.grafias.get(mejor) ?? 0) ? g : mejor,
      );
      return { clave, nombre, cursoIds: grupo.cursoIds, variantes };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  return { materias, cursosSinNombre, sospechosas: parejasSospechosas(materias) };
}

/**
 * Materias cuya clave es prefijo de otra: «matematicas» dentro de
 * «matematicas ii» y de «matematicas 1o». Son casi siempre la misma materia
 * escrita de dos formas, pero a veces no lo son, así que salen en el informe
 * y las junta una persona.
 */
export function parejasSospechosas(
  materias: readonly { clave: string; nombre: string }[],
): ParejaSospechosa[] {
  const pares: ParejaSospechosa[] = [];
  for (const a of materias) {
    for (const b of materias) {
      if (a.clave === b.clave) continue;
      if (b.clave.startsWith(`${a.clave} `)) {
        pares.push({
          claveCorta: a.clave,
          claveLarga: b.clave,
          nombreCorto: a.nombre,
          nombreLargo: b.nombre,
          motivo: 'UNA_ES_PREFIJO_DE_LA_OTRA',
        });
      }
    }
  }
  return pares;
}
