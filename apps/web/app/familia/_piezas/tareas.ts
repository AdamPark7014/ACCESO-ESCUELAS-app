/**
 * Las tareas que están por vencer, de todos los hijos, en una sola lista.
 *
 * `GET /cursos` ya viene filtrado a los grupos de los hijos del tutor
 * (`lms.service.ts`), pero devuelve el curso entero con TODAS sus tareas,
 * incluidas las de agosto. Un papá no quiere el temario: quiere saber qué hay
 * que entregar esta semana.
 *
 * Lo que NO se puede decir aquí: si el niño ya entregó. `tarea._count.entregas`
 * es el número de entregas del GRUPO, no de este alumno, y confundirlo sería
 * decirle a una familia que su hijo entregó cuando entregaron sus compañeros.
 * Para eso hace falta que la API devuelva las entregas del alumno; hasta
 * entonces la pantalla solo enseña qué toca y cuándo.
 */

import type { CursoConTareas, HijoPortalFamilia } from '@escuela/dominio';

export interface TareaProxima {
  id: string;
  titulo: string;
  curso: string;
  /** De qué hijo es. Con dos hijos en distintos grupos, sin esto no se entiende. */
  hijo: string;
  venceEn: string;
}

/** Los próximos `limite` vencimientos dentro de la ventana de `dias`. */
export function tareasProximas(
  cursos: CursoConTareas[],
  hijos: HijoPortalFamilia[],
  { limite = 5, dias = 21, ahora = new Date() } = {},
): TareaProxima[] {
  // Un grupo puede tener varios hijos matriculados solo en familias con
  // gemelos, pero el caso existe: se queda el primero y se anota el grupo.
  const hijoDeGrupo = new Map<string, string>();
  for (const h of hijos) {
    if (h.grupo && !hijoDeGrupo.has(h.grupo.id)) hijoDeGrupo.set(h.grupo.id, h.persona.nombre);
  }

  const desde = ahora.getTime();
  const hasta = desde + dias * 86_400_000;

  return cursos
    .flatMap((curso) =>
      (curso.tareas ?? [])
        .filter((t) => {
          if (!t.venceEn) return false;
          const cuando = Date.parse(t.venceEn);
          return cuando >= desde && cuando <= hasta;
        })
        .map<TareaProxima>((t) => ({
          id: t.id,
          titulo: t.titulo,
          curso: curso.nombre,
          hijo: hijoDeGrupo.get(curso.grupoId) ?? curso.grupo?.nombre ?? 'tu hijo',
          venceEn: t.venceEn!,
        })),
    )
    .sort((a, b) => a.venceEn.localeCompare(b.venceEn))
    .slice(0, limite);
}
