import type { FiltrosPagosCaja, MedioColegio } from '../../../lib/api';
import { correrDias } from '../../../lib/reloj';

/**
 * Los filtros del historial de caja, sin React. Todo es «día del colegio»
 * (AAAA-MM-DD): el servidor los mide en la zona del plantel, así que aquí no
 * se convierten horas ni zonas.
 */

export type RangoRapido = 'hoy' | 'ayer' | '7dias' | 'mes';

export const ETIQUETA_RANGO: Record<RangoRapido, string> = {
  hoy: 'Hoy',
  ayer: 'Ayer',
  '7dias': 'Últimos 7 días',
  mes: 'Este mes',
};

/** Los días que cubre un atajo, contando desde `hoy` (el día del colegio). */
export function rangoRapido(r: RangoRapido, hoy: string): { desde: string; hasta: string } {
  switch (r) {
    case 'hoy':
      return { desde: hoy, hasta: hoy };
    case 'ayer': {
      const ayer = correrDias(hoy, -1);
      return { desde: ayer, hasta: ayer };
    }
    case '7dias':
      return { desde: correrDias(hoy, -6), hasta: hoy };
    case 'mes':
      return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  }
}

/** Si las fechas puestas coinciden con un atajo, cuál (para pintarlo marcado). */
export function rangoActivo(desde: string, hasta: string, hoy: string): RangoRapido | null {
  for (const r of ['hoy', 'ayer', '7dias', 'mes'] as const) {
    const x = rangoRapido(r, hoy);
    if (x.desde === desde && x.hasta === hasta) return r;
  }
  return null;
}

export interface FiltrosPagos {
  desde: string;
  hasta: string;
  medio: '' | MedioColegio;
  estado: '' | 'PAGADO' | 'ANULADO';
  cajeroId: string;
  q: string;
}

/** Por omisión: lo de hoy, de todos. Lo que la cajera necesita al abrir la pestaña. */
export function filtrosIniciales(hoy: string, parcial: Partial<FiltrosPagos> = {}): FiltrosPagos {
  return { desde: hoy, hasta: hoy, medio: '', estado: '', cajeroId: '', q: '', ...parcial };
}

/** ¿Cambió algo respecto de «hoy, todo»? Decide si se ofrece «Quitar filtros». */
export function hayFiltros(f: FiltrosPagos, hoy: string): boolean {
  return (
    f.desde !== hoy ||
    f.hasta !== hoy ||
    Boolean(f.medio || f.estado || f.cajeroId || f.q.trim())
  );
}

/** Lo que se le pide al servidor. Un día invertido se endereza (desde ≤ hasta) en vez de devolver cero. */
export function filtrosAConsulta(f: FiltrosPagos, pagina: number, porPagina = 25): FiltrosPagosCaja {
  const [desde, hasta] = f.desde && f.hasta && f.desde > f.hasta ? [f.hasta, f.desde] : [f.desde, f.hasta];
  return {
    desde: desde || undefined,
    hasta: hasta || undefined,
    medio: f.medio || undefined,
    estado: f.estado || undefined,
    cajeroId: f.cajeroId || undefined,
    q: f.q.trim() || undefined,
    pagina,
    porPagina,
  };
}

/** «Colegiatura octubre» o «Colegiatura octubre y 1 más». */
export function resumenDeConceptos(conceptos: readonly string[]): string {
  if (conceptos.length === 0) return '—';
  if (conceptos.length === 1) return conceptos[0];
  return `${conceptos[0]} y ${conceptos.length - 1} más`;
}

/** «Sofía Rojas» o «Sofía Rojas y 1 más». */
export function resumenDeAlumnos(alumnos: readonly string[]): string {
  if (alumnos.length === 0) return 'Sin alumno';
  if (alumnos.length === 1) return alumnos[0];
  return `${alumnos[0]} y ${alumnos.length - 1} más`;
}

/** Cuánto es «el 1 de cada N»: «Página 2 de 7». Nunca «página 0 de 0». */
export function textoDePagina(pagina: number, paginas: number): string {
  return `Página ${Math.max(1, pagina)} de ${Math.max(1, paginas)}`;
}

/** «12 cobros» / «1 cobro». */
export function cuantosCobros(n: number): string {
  return `${n} ${n === 1 ? 'cobro' : 'cobros'}`;
}
