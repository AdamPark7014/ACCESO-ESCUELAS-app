/**
 * La lógica de la caseta que no necesita React, para poder probarla.
 *
 * Tres preguntas que el guardia se hace a las 7:30 con la fila llena:
 * «¿quién no pasó?» (el filtro), «¿lo que veo es de ahora?» (la frescura) y
 * «¿qué tecla era?» (los atajos).
 */

export type FiltroPaso = 'todos' | 'entradas' | 'salidas' | 'no-pasaron';

interface PasoMinimo {
  exitoso: boolean;
  puerta?: { sentido?: string | null } | null;
}

export function coincideFiltro(p: PasoMinimo, filtro: FiltroPaso): boolean {
  switch (filtro) {
    case 'entradas':
      return p.exitoso && p.puerta?.sentido === 'ENTRADA';
    case 'salidas':
      return p.exitoso && p.puerta?.sentido === 'SALIDA';
    case 'no-pasaron':
      return !p.exitoso;
    default:
      return true;
  }
}

export function resumenDePasos(lista: readonly PasoMinimo[]) {
  let entradas = 0;
  let salidas = 0;
  let denegados = 0;
  for (const p of lista) {
    if (!p.exitoso) denegados++;
    else if (p.puerta?.sentido === 'ENTRADA') entradas++;
    else if (p.puerta?.sentido === 'SALIDA') salidas++;
  }
  return { entradas, salidas, denegados, todos: lista.length };
}

/**
 * Segundos sin una respuesta buena a partir de los cuales la pantalla se
 * declara congelada. El sondeo va cada 5 s: seis vueltas perdidas seguidas
 * ya no son una petición lenta, son una red caída o una API muerta.
 */
export const UMBRAL_CONGELADA_S = 30;

export type Frescura = 'cargando' | 'al-dia' | 'congelada' | 'pausada' | 'sin-red';

export function frescura(opciones: {
  segundosDesdeUltima: number | null;
  motivoPausa: 'pestaña-oculta' | 'error' | null;
  enLinea: boolean;
}): Frescura {
  if (!opciones.enLinea) return 'sin-red';
  if (opciones.motivoPausa === 'pestaña-oculta') return 'pausada';
  if (opciones.motivoPausa === 'error') return 'congelada';
  if (opciones.segundosDesdeUltima === null) return 'cargando';
  return opciones.segundosDesdeUltima >= UMBRAL_CONGELADA_S ? 'congelada' : 'al-dia';
}

/* ── Atajos de teclado ──────────────────────────────────────────────────── */

export type AccionAtajo = 'buscar' | 'limpiar' | 'refrescar' | 'pantalla-completa' | 'filtro';

export const ATAJOS: Array<{ tecla: string; que: string }> = [
  { tecla: '/', que: 'buscar' },
  { tecla: 'Esc', que: 'borrar la búsqueda y el filtro' },
  { tecla: 'R', que: 'actualizar ahora' },
  { tecla: '1–4', que: 'todos · entradas · salidas · no pasaron' },
  { tecla: 'F', que: 'pantalla completa' },
];

const FILTRO_POR_NUMERO: Record<string, FiltroPaso> = {
  '1': 'todos',
  '2': 'entradas',
  '3': 'salidas',
  '4': 'no-pasaron',
};

/**
 * Traduce una tecla a una acción. Mientras se escribe en un campo solo vale
 * Esc: si no, buscar a «Rafael» dispararía «actualizar» con la R.
 */
export function atajoDe(
  e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean },
  escribiendo: boolean,
): { accion: AccionAtajo; filtro?: FiltroPaso } | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Escape') return { accion: 'limpiar' };
  if (escribiendo) return null;
  if (e.key === '/') return { accion: 'buscar' };
  const k = e.key.toLowerCase();
  if (k === 'r') return { accion: 'refrescar' };
  if (k === 'f') return { accion: 'pantalla-completa' };
  if (FILTRO_POR_NUMERO[e.key]) return { accion: 'filtro', filtro: FILTRO_POR_NUMERO[e.key] };
  return null;
}
