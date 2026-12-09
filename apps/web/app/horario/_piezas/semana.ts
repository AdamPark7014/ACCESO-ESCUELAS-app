/** El horario en pantalla. Puro, para `tsx --test`. */
import { rangoDeHoras } from '@escuela/dominio';
import type { BloqueDelHorario, EstadoClase } from '../../../lib/api';

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;

export const ESTADO_CLASE_LEGIBLE: Record<EstadoClase, string> = {
  PRESENTE: 'Presente',
  RETARDO: 'Retardo',
  FALTA: 'Falta',
  JUSTIFICADA: 'Justificada',
};

/** Lunes a viernes siempre; sábado y domingo solo si tienen clases. */
export function diasVisibles(bloques: readonly BloqueDelHorario[]): number[] {
  const dias = [1, 2, 3, 4, 5];
  for (const d of [6, 7]) if (bloques.some((b) => b.dia === d)) dias.push(d);
  return dias;
}

export function delDia(bloques: readonly BloqueDelHorario[], dia: number): BloqueDelHorario[] {
  return bloques.filter((b) => b.dia === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/** Día del colegio de hoy («AAAA-MM-DD») y su día ISO, en la zona del plantel. */
export function hoyDelColegio(zona = 'America/Mexico_City', ahora = new Date()): { fecha: string; dia: number } {
  const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(ahora);
  const d = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  return { fecha, dia: d === 0 ? 7 : d };
}

/** «8:00–8:50»: el mismo formato que la inscripción y las apps (`rangoDeHoras` de `@escuela/dominio`). */
export function rango(b: Pick<BloqueDelHorario, 'inicio' | 'fin'>): string {
  return rangoDeHoras(b.inicio, b.fin);
}
