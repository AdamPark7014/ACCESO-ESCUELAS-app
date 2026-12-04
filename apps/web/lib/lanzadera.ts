import { GRUPOS, TITULO_GRUPO, puntuar, type GrupoDestino } from '../components/destinos';

/**
 * Cómo se reparten los módulos en la lanzadera del teléfono (la hoja que abre
 * «Más»). Va aparte de la pieza para poder probarlo sin pintar nada.
 *
 * Sin búsqueda: las tres secciones de siempre —Día a día, Escuela,
 * Administración—, sin las que quedan vacías. Con búsqueda: una sola lista, los
 * que mejor casan primero, con el mismo `puntuar` de la paleta (Ctrl+K), así
 * que «faltas» encuentra Inasistencia y «calificaciones» encuentra Boletas.
 */
export interface FichaBase {
  href: string;
  etiqueta: string;
  palabras?: string;
  grupo: GrupoDestino;
}

export interface SeccionLanzadera<T extends FichaBase> {
  /** `null` cuando es la lista de resultados de una búsqueda: no lleva rótulo. */
  titulo: string | null;
  fichas: T[];
}

export function seccionesDeLanzadera<T extends FichaBase>(
  destinos: readonly T[],
  consulta: string,
): SeccionLanzadera<T>[] {
  if (!consulta.trim()) {
    return GRUPOS.map((g) => ({ titulo: TITULO_GRUPO[g], fichas: destinos.filter((d) => d.grupo === g) })).filter(
      (s) => s.fichas.length > 0,
    );
  }
  const puntuadas = destinos
    .map((d, i) => ({ d, p: puntuar(d, consulta), i }))
    .filter((x) => x.p > 0)
    // Empate: el orden en que se declararon (`sort` ya es estable, pero se dice).
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.d);
  return puntuadas.length ? [{ titulo: null, fichas: puntuadas }] : [];
}
