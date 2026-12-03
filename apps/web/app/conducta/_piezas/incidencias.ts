/**
 * Conducta e incidencias en pantalla. Pura, para probarla con `tsx --test`.
 */
import type { EstadoIncidencia, GravedadIncidencia, Incidencia, TipoIncidencia } from '../../../lib/api';

export const TIPO_LEGIBLE: Record<TipoIncidencia, string> = {
  CONDUCTA: 'Conducta',
  ACOSO: 'Acoso',
  DANO_MATERIAL: 'Daño material',
  ACADEMICA: 'Académica',
  SALUD: 'Salud',
  OTRA: 'Otra',
};

export const GRAVEDAD_LEGIBLE: Record<GravedadIncidencia, string> = {
  LEVE: 'Leve',
  MODERADA: 'Moderada',
  GRAVE: 'Grave',
};

export const ESTADO_LEGIBLE: Record<EstadoIncidencia, string> = {
  ABIERTA: 'Abierta',
  EN_SEGUIMIENTO: 'En seguimiento',
  CERRADA: 'Cerrada',
};

/** Lo que importa decir de la familia: si ya sabe y si ya lo leyó. */
export function familiaSabe(i: Pick<Incidencia, 'avisadaEn' | 'enteradoEn'>): string {
  if (!i.avisadaEn) return 'La familia no ha sido avisada';
  if (!i.enteradoEn) return 'Avisada; aún no la lee';
  return 'La familia está enterada';
}

/**
 * Orden de la bandeja: primero lo que pide acción (abiertas graves), luego lo
 * más reciente. Una cerrada nunca va arriba de una abierta.
 */
export function ordenar(xs: Incidencia[]): Incidencia[] {
  const peso = (i: Incidencia) =>
    (i.estado === 'CERRADA' ? 0 : 100) + (i.gravedad === 'GRAVE' ? 20 : i.gravedad === 'MODERADA' ? 10 : 0);
  return [...xs].sort((a, b) => peso(b) - peso(a) || b.ocurrioEn.localeCompare(a.ocurrioEn));
}

/** «Hoy» como valor de un `<input type="datetime-local">` en la hora del aparato. */
export function ahoraParaInput(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
