import type { DiaNoLaborable, TipoDiaNoLaborable } from '../../../lib/api';

/**
 * Los días sin clases, indexados por fecha.
 *
 * Un mismo día puede traer más de una fila —el consejo técnico de preescolar y
 * el de primaria son dos renglones con la misma fecha—, así que el mapa guarda
 * listas. La rejilla pinta «sin clases» si hay al menos una; el panel del día
 * dice para quién.
 */
export function sinClasesPorDia(dias: readonly DiaNoLaborable[]): Map<string, DiaNoLaborable[]> {
  const mapa = new Map<string, DiaNoLaborable[]>();
  for (const d of dias) {
    const clave = d.fecha.slice(0, 10);
    const lista = mapa.get(clave);
    if (lista) lista.push(d);
    else mapa.set(clave, [d]);
  }
  return mapa;
}

export const ETIQUETA_SIN_CLASES: Record<TipoDiaNoLaborable, string> = {
  FESTIVO_OFICIAL: 'Festivo oficial',
  VACACIONES: 'Vacaciones',
  CONSEJO_TECNICO: 'Consejo técnico',
  SUSPENSION: 'Suspensión de labores',
  ASUETO_DEL_PLANTEL: 'Asueto del plantel',
};

export const ETIQUETA_NIVEL: Record<string, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};

/** «Consejo técnico · solo preescolar», o «Vacaciones» si cierra todo el plantel. */
export function describirSinClases(d: Pick<DiaNoLaborable, 'tipo' | 'nivel'>): string {
  const tipo = ETIQUETA_SIN_CLASES[d.tipo] ?? d.tipo;
  return d.nivel ? `${tipo} · solo ${(ETIQUETA_NIVEL[d.nivel] ?? d.nivel).toLowerCase()}` : tipo;
}

/** Cuántos días distintos de lunes a viernes del mes no hay clases para nadie. */
export function diasHabilesPerdidos(
  mapa: ReadonlyMap<string, readonly DiaNoLaborable[]>,
  claves: readonly { clave: string; delMes: boolean; finDeSemana: boolean }[],
): number {
  return claves.filter(
    (c) => c.delMes && !c.finDeSemana && (mapa.get(c.clave) ?? []).some((d) => d.nivel === null),
  ).length;
}
