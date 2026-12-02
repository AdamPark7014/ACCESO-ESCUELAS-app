/**
 * Calificar con rúbrica por niveles. Puro.
 *
 * Cada criterio vale `maxPuntos`; el docente elige un nivel (que vale ciertos
 * puntos) por criterio. La calificación sale en la escala del colegio (0 a
 * 100): puntos obtenidos sobre puntos posibles. Un criterio sin evaluar hace
 * que la rúbrica esté incompleta y no da calificación todavía.
 */

export interface CriterioConNiveles {
  id: string;
  nombre: string;
  maxPuntos: number;
  niveles: Array<{ id: string; puntos: number }>;
}

export interface EleccionCriterio {
  criterioId: string;
  nivelId: string;
  comentario?: string | null;
}

export type ResultadoRubrica =
  | {
      ok: true;
      completa: boolean;
      evaluaciones: Array<{
        criterioId: string;
        nivelId: string;
        puntos: number;
        comentario: string | null;
      }>;
      calificacion: number | null;
    }
  | { ok: false; error: string };

export function calificarConRubrica(
  criterios: CriterioConNiveles[],
  elecciones: EleccionCriterio[],
): ResultadoRubrica {
  if (criterios.length === 0) return { ok: false, error: 'La rúbrica no tiene criterios.' };
  const porCriterio = new Map(criterios.map((c) => [c.id, c]));
  const vistos = new Set<string>();
  const evaluaciones: Array<{
    criterioId: string;
    nivelId: string;
    puntos: number;
    comentario: string | null;
  }> = [];

  for (const e of elecciones) {
    const c = porCriterio.get(e.criterioId);
    if (!c) return { ok: false, error: 'Un criterio no es de esta rúbrica.' };
    if (vistos.has(c.id)) return { ok: false, error: `El criterio «${c.nombre}» viene dos veces.` };
    vistos.add(c.id);
    const nivel = c.niveles.find((n) => n.id === e.nivelId);
    if (!nivel) return { ok: false, error: `Ese nivel no es del criterio «${c.nombre}».` };
    evaluaciones.push({
      criterioId: c.id,
      nivelId: nivel.id,
      // Un nivel mal capturado no puede dar más que el criterio.
      puntos: Math.max(0, Math.min(nivel.puntos, c.maxPuntos)),
      comentario: e.comentario?.trim() ? e.comentario.trim().slice(0, 500) : null,
    });
  }

  const completa = criterios.every((c) => vistos.has(c.id));
  const posibles = criterios.reduce((s, c) => s + Math.max(0, c.maxPuntos), 0);
  const obtenidos = evaluaciones.reduce((s, e) => s + e.puntos, 0);
  const calificacion =
    completa && posibles > 0 ? Math.round((obtenidos / posibles) * 1000) / 10 : null;
  return { ok: true, completa, evaluaciones, calificacion };
}
