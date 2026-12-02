/**
 * Libro de calificaciones con categorías y ponderación. Puro.
 *
 * Cómo se calcula el promedio de un alumno en un periodo:
 *  1. Cada tarea vale sus `puntos` dentro de su categoría (10 si no tiene).
 *  2. La calificación de cada tarea va de 0 a 100 (escala del colegio).
 *  3. Una tarea exenta no cuenta. Una vencida sin entrega cuenta 0. Una que
 *     todavía no vence y no tiene nota no cuenta (aún no hay qué medir).
 *  4. El promedio de la categoría es el promedio ponderado por puntos.
 *  5. El total es el promedio de las categorías ponderado por su peso; las
 *     categorías que todavía no tienen nada que medir no cuentan y los pesos
 *     del resto se reparten (si no, un alumno saldría reprobado en septiembre
 *     solo porque aún no hay exámenes).
 *  6. Sin categorías definidas, todas las tareas cuentan en una sola bolsa.
 */

export interface CategoriaLibro {
  id: string;
  nombre: string;
  peso: number;
}

export interface TareaLibro {
  id: string;
  categoriaId: string | null;
  puntos: number | null;
  venceEn: Date | null;
}

export interface NotaLibro {
  calificacion: number | null;
  exenta: boolean;
  entregada: boolean;
  /** Prórroga del alumno, si la hay. */
  venceEnPropio?: Date | null;
}

export interface PromedioAlumno {
  porCategoria: Array<{
    categoriaId: string | null;
    nombre: string;
    peso: number;
    promedio: number | null;
  }>;
  total: number | null;
}

const PUNTOS_POR_OMISION = 10;
const SIN_CATEGORIA = { id: null as string | null, nombre: 'Sin categoría' };

export function valorQueCuenta(
  t: TareaLibro,
  n: NotaLibro | undefined,
  ahora: Date,
): number | null {
  if (n?.exenta) return null;
  if (n && n.calificacion !== null) return n.calificacion;
  const vence =
    n?.venceEnPropio && (!t.venceEn || n.venceEnPropio > t.venceEn) ? n.venceEnPropio : t.venceEn;
  if (vence && vence <= ahora && !n?.entregada) return 0;
  return null;
}

export function promedioDeAlumno(
  categorias: CategoriaLibro[],
  tareas: TareaLibro[],
  notas: Map<string, NotaLibro>,
  ahora: Date,
): PromedioAlumno {
  const grupos =
    categorias.length > 0
      ? [
          ...categorias.map((c) => ({ id: c.id as string | null, nombre: c.nombre, peso: c.peso })),
          // Tareas sin categoría cuando sí hay categorías: no cuentan para el total, pero se ven.
          { ...SIN_CATEGORIA, peso: 0 },
        ]
      : [{ ...SIN_CATEGORIA, peso: 100 }];
  const idsCategoria = new Set(categorias.map((c) => c.id));

  const porCategoria = grupos.map((g) => {
    let suma = 0;
    let pesos = 0;
    for (const t of tareas) {
      const suya =
        categorias.length === 0
          ? true
          : g.id === null
            ? !t.categoriaId || !idsCategoria.has(t.categoriaId)
            : t.categoriaId === g.id;
      if (!suya) continue;
      const v = valorQueCuenta(t, notas.get(t.id), ahora);
      if (v === null) continue;
      const w = t.puntos && t.puntos > 0 ? t.puntos : PUNTOS_POR_OMISION;
      suma += v * w;
      pesos += w;
    }
    return {
      categoriaId: g.id,
      nombre: g.nombre,
      peso: g.peso,
      promedio: pesos > 0 ? Math.round((suma / pesos) * 10) / 10 : null,
    };
  });

  const conDato = porCategoria.filter((c) => c.promedio !== null && c.peso > 0);
  const pesoTotal = conDato.reduce((s, c) => s + c.peso, 0);
  const total =
    pesoTotal > 0
      ? Math.round(
          (conDato.reduce((s, c) => s + (c.promedio as number) * c.peso, 0) / pesoTotal) * 10,
        ) / 10
      : null;
  // Las tareas sin categoría se ven solo si existen.
  return {
    porCategoria: porCategoria.filter(
      (c) => c.categoriaId !== null || categorias.length === 0 || c.promedio !== null,
    ),
    total,
  };
}

/** Los pesos de las categorías de un curso tienen que sumar 100. */
export function revisarPesos(pesos: number[]): string | null {
  if (pesos.some((p) => !(p > 0) || p > 100)) return 'Cada peso va de 1 a 100.';
  const suma = Math.round(pesos.reduce((s, p) => s + p, 0) * 100) / 100;
  if (suma > 100) return `Los pesos suman ${suma}; no pueden pasar de 100.`;
  return null;
}
