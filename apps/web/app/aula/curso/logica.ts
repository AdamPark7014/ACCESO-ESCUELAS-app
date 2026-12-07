/**
 * Lógica pura del constructor de curso (Tanda 2). Sin React: se prueba en `logica.spec.ts`.
 * El servidor vuelve a decidir todo al mover (`unidades.service.ts → mover`); esto solo adelanta en pantalla
 * lo que va a pasar, para que el maestro lo vea antes de soltar.
 */
import type { ElementoDeUnidad, EstadoUnidad, UnidadDelCurso } from '../../../lib/api-unidades';

export const SIN_UNIDAD = 'sin-unidad';

export type Columnas = Record<string, ElementoDeUnidad[]>;

export const llaveDe = (e: Pick<ElementoDeUnidad, 'tipo' | 'id'>) => `${e.tipo}:${e.id}`;

/** Columnas por id de unidad (más «sin unidad»), en el orden que manda el servidor. */
export function columnasDe(unidades: UnidadDelCurso[], sinUnidad: ElementoDeUnidad[]): Columnas {
  const c: Columnas = { [SIN_UNIDAD]: [...sinUnidad] };
  for (const u of unidades) c[u.id] = [...u.elementos];
  return c;
}

/** En qué columna está un elemento (por su llave) o, si la llave es de columna, esa misma. */
export function columnaDe(columnas: Columnas, llave: string): string | null {
  if (llave in columnas) return llave;
  for (const [col, lista] of Object.entries(columnas)) if (lista.some((e) => llaveDe(e) === llave)) return col;
  return null;
}

/** Saca el elemento de donde esté y lo mete en `destino` en la posición `indice` (acotada). */
export function moverEntreColumnas(columnas: Columnas, llave: string, destino: string, indice: number): Columnas {
  const origen = columnaDe(columnas, llave);
  if (!origen || !(destino in columnas)) return columnas;
  const elemento = columnas[origen].find((e) => llaveDe(e) === llave)!;
  const sinEl = columnas[origen].filter((e) => llaveDe(e) !== llave);
  const base = origen === destino ? sinEl : [...columnas[destino]];
  const i = Math.max(0, Math.min(indice, base.length));
  const nueva = [...base.slice(0, i), elemento, ...base.slice(i)];
  return { ...columnas, [origen]: origen === destino ? nueva : sinEl, [destino]: nueva };
}

/** Fin del día (23:59:59.999) en la zona de la escuela, como lo calcula el servidor. */
export function finDelDiaEn(fechaIso: string, zona: string): Date {
  const f = new Date(fechaIso);
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(f);
  // Medianoche local del día siguiente menos 1 ms: se busca el desfase de la zona en ese instante.
  const [a, m, d] = partes.split('-').map(Number);
  const utcMediodia = Date.UTC(a, m - 1, d, 12);
  const local = new Date(new Date(utcMediodia).toLocaleString('en-US', { timeZone: zona }));
  const desfase = utcMediodia - Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes());
  return new Date(Date.UTC(a, m - 1, d, 23, 59, 59, 999) + desfase);
}

export interface Adelanto {
  /** Fecha nueva si la de entrega cae fuera de la unidad; null si no cambia. */
  nuevaFecha: Date | null;
  /** Qué pasa con lo que ve la familia. */
  visibilidad: 'IGUAL' | 'SE_OCULTA' | 'SE_MUESTRA';
}

const visible = (estado: EstadoUnidad | null) => estado === null || estado === 'PUBLICADA';

/** Lo que pasará al soltar un elemento en una unidad (el mismo cálculo que `consecuenciaDeMover` del servidor). */
export function adelantoDeMover(
  elemento: Pick<ElementoDeUnidad, 'tipo' | 'venceEn'>,
  origen: Pick<UnidadDelCurso, 'estado'> | null,
  destino: Pick<UnidadDelCurso, 'estado' | 'iniciaEn' | 'terminaEn'> | null,
  zona: string,
): Adelanto {
  let nuevaFecha: Date | null = null;
  const limite = destino?.terminaEn ?? destino?.iniciaEn ?? null;
  if (elemento.tipo === 'TAREA' && elemento.venceEn && destino && limite) {
    const vence = new Date(elemento.venceEn).getTime();
    const inicio = destino.iniciaEn ? new Date(destino.iniciaEn).getTime() : null;
    const fin = finDelDiaEn(limite, zona).getTime();
    if (vence > fin || (inicio !== null && vence < inicio)) nuevaFecha = new Date(fin);
  }
  const antes = visible(origen?.estado ?? null);
  const despues = visible(destino?.estado ?? null);
  return { nuevaFecha, visibilidad: antes === despues ? 'IGUAL' : despues ? 'SE_MUESTRA' : 'SE_OCULTA' };
}

export function textoDeEstado(u: Pick<UnidadDelCurso, 'estado' | 'publicaEn'>, fecha: (iso: string) => string): string {
  if (u.estado === 'BORRADOR') return 'Borrador';
  if (u.estado === 'PROGRAMADA' && u.publicaEn) return `Sale el ${fecha(u.publicaEn)}`;
  return 'Publicada';
}

/** Suma de % de las unidades; sirve para avisar si pasa de 100. */
export function sumaDePesos(unidades: Pick<UnidadDelCurso, 'pesoPct'>[]): number {
  return Math.round(unidades.reduce((s, u) => s + (u.pesoPct ?? 0), 0) * 10) / 10;
}

/** Título de un material a partir del nombre del archivo que se soltó. */
export function tituloDeArchivo(nombre: string): string {
  const sinExt = nombre.replace(/\.[a-z0-9]{1,5}$/i, '');
  const limpio = sinExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (limpio || 'Material').slice(0, 120);
}

/** `YYYY-MM-DD` del día de un instante en la zona de la escuela. */
export function diaEnZona(iso: string | Date, zona: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** Instante de `dia` (YYYY-MM-DD) a la hora `hh:mm` en la zona de la escuela. */
export function instanteEnZona(dia: string, hhmm: string, zona: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const comoUtc = Date.UTC(a, m - 1, d, h, mi);
  const local = new Date(new Date(comoUtc).toLocaleString('en-US', { timeZone: zona }));
  const desfase = comoUtc - Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes());
  return new Date(comoUtc + desfase);
}

/** La misma hora de entrega, otro día (al soltar una tarea en el calendario). */
export function moverAlDia(venceEn: string, dia: string, zona: string): Date {
  const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(venceEn));
  return instanteEnZona(dia, hhmm, zona);
}

/** Las semanas (lunes a domingo) que cubren el mes de `ancla` (YYYY-MM-01). */
export function rejillaDelMes(ancla: string): string[][] {
  const [a, m] = ancla.split('-').map(Number);
  const primero = new Date(Date.UTC(a, m - 1, 1));
  const desdeLunes = (primero.getUTCDay() + 6) % 7;
  const inicio = new Date(primero.getTime() - desdeLunes * 86_400_000);
  const semanas: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const semana: string[] = [];
    for (let d = 0; d < 7; d++) semana.push(new Date(inicio.getTime() + (w * 7 + d) * 86_400_000).toISOString().slice(0, 10));
    if (w >= 4 && Number(semana[0].slice(5, 7)) !== m) break;
    semanas.push(semana);
  }
  return semanas;
}
