/**
 * Un calendario por grupo de niveles (spec `docs/SPEC-CALENDARIOS.md`, decisión de Adam del 05-12-2026).
 *
 * Cada calendario lleva su propio ciclo vigente, con sus fechas, periodos, cierre, boletas y cargos. Un colegio que
 * solo tiene básica vive en un calendario, como siempre; uno con universidad tiene dos ciclos vigentes a la vez.
 * La regla vive aquí para que la API y la web no copien listas de niveles.
 */
import type { Calendario } from './enums';

/** Qué calendario sigue un nivel. Universidad va aparte; de preescolar a prepa comparten el ciclo SEP. */
export function calendarioDeNivel(nivel: string | null | undefined): Calendario {
  return nivel === 'UNIVERSIDAD' ? 'SUPERIOR' : 'ESCOLAR_SEP';
}

/** Los calendarios que necesita un colegio con estos niveles, en orden fijo y sin repetir. */
export function calendariosDeNiveles(niveles: ReadonlyArray<string>): Calendario[] {
  const usados = new Set(niveles.map((n) => calendarioDeNivel(n)));
  return (['ESCOLAR_SEP', 'SUPERIOR', 'GUARDERIA'] as const).filter((c) => usados.has(c));
}

/** Nombre corto para la pantalla. */
export const NOMBRE_CALENDARIO: Readonly<Record<Calendario, string>> = {
  ESCOLAR_SEP: 'Básica y media superior',
  SUPERIOR: 'Universidad',
  GUARDERIA: 'Guardería',
};
