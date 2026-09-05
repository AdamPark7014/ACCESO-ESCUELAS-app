import type { BoletaConSnapshot, EntradaSnapshotBoleta } from '@escuela/dominio';
import {
  CALIFICACION_APROBATORIA,
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
} from '../../../lib/api';

/**
 * La escala de calificación del plantel y cómo se escribe.
 *
 * ── Por qué existe este archivo ──
 *
 * La pantalla anterior pedía la calificación con
 * `inputProps={{ step: 0.1, min: 0, max: 10 }}` y el valor por omisión `8`.
 * Las 1 534 calificaciones sembradas van de 55 a 100. O sea que el formulario
 * ofrecía una escala que no es la del colegio, y el 8 que capturaba un docente
 * quedaba en la boleta al lado de un 85 sin que nada avisara. El esquema
 * declara `valor Float` y el API no valida rango: no hay red debajo.
 *
 * Aquí vive la escala una sola vez —el rango, el mínimo aprobatorio y cómo se
 * imprime un número— para que la captura, la lista y la hoja impresa no puedan
 * discrepar.
 */

/** Cifra tal como se lee en una boleta: entera si lo es, un decimal si no. */
export function comoCalificacion(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1);
}

export function esAprobatoria(valor: number): boolean {
  return valor >= CALIFICACION_APROBATORIA;
}

/**
 * Lo que teclea una persona → un número que se puede guardar, o el motivo por
 * el que no.
 *
 * Acepta la coma decimal porque en México se escribe «8,5» tan a menudo como
 * «8.5», y rechazar eso en silencio deja al docente mirando un campo que no
 * reacciona.
 */
export function leerCalificacion(texto: string): { valor: number } | { error: string } {
  const limpio = texto.trim().replace(',', '.');
  if (limpio === '') return { error: 'Sin capturar.' };
  const n = Number(limpio);
  if (!Number.isFinite(n)) return { error: 'Eso no es un número.' };
  if (n < CALIFICACION_MINIMA || n > CALIFICACION_MAXIMA) {
    return {
      error: `Fuera de la escala del colegio, que va de ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}.`,
    };
  }
  return { valor: n };
}

/** Promedio de las materias de una boleta. `null` si no hay ninguna. */
export function promedioDe(entradas: readonly EntradaSnapshotBoleta[]): number | null {
  if (entradas.length === 0) return null;
  const suma = entradas.reduce((t, e) => t + e.valor, 0);
  return Math.round((suma / entradas.length) * 10) / 10;
}

/**
 * El `snapshot` viene del campo JSON de Prisma, así que en tiempo de ejecución
 * puede ser cualquier cosa: las boletas creadas antes de que existiera
 * `armarSnapshot` traen `[]`, y un JSON mal formado llegaría como objeto. Se
 * comprueba aquí una vez y no en las cuatro pantallas que lo pintan.
 */
export function entradasDe(boleta: BoletaConSnapshot): EntradaSnapshotBoleta[] {
  return Array.isArray(boleta.snapshot) ? boleta.snapshot : [];
}

/**
 * `2026-T1` → `Trimestre 1 · 2026`.
 *
 * El periodo es una cadena libre en la base (`Calificacion.periodo`), no un
 * enum: no hay catálogo que consultar y el colegio puede escribir lo que
 * quiera. Lo que sí se puede es reconocer la convención que usa el plantel y
 * escribirla en cristiano; cualquier otra cosa se deja intacta, que es mejor
 * que inventarle un nombre.
 */
export function periodoLegible(periodo: string): string {
  const m = /^(\d{4})-([A-Za-z])(\d+)$/.exec(periodo.trim());
  if (!m) return periodo;
  const [, anio, letra, numero] = m;
  const nombre =
    letra!.toUpperCase() === 'T'
      ? 'Trimestre'
      : letra!.toUpperCase() === 'B'
        ? 'Bimestre'
        : letra!.toUpperCase() === 'S'
          ? 'Semestre'
          : null;
  return nombre ? `${nombre} ${numero} · ${anio}` : periodo;
}

/** Los periodos que de verdad existen en los datos, del más nuevo al más viejo. */
export function periodosDe(boletas: readonly { periodo: string }[]): string[] {
  return [...new Set(boletas.map((b) => b.periodo))].sort().reverse();
}
