/**
 * La única forma de escribir una hora y un rango de horas en web, Android e iOS: 24 h, sin cero inicial y con raya
 * («8:00–9:30»). Antes el horario decía «9:00 a 10:30» y la inscripción «9:00–10:30» (capataz, 07-12-2026).
 * Android (`Horas.kt`) e iOS (`Horas.swift`) copian estas dos funciones con las mismas pruebas.
 */

/** «08:05» → «8:05». */
export function horaSinCero(hhmm: string): string {
  return hhmm.replace(/^0(\d)/, '$1');
}

/** «08:00», «09:30» → «8:00–9:30». */
export function rangoDeHoras(inicio: string, fin: string): string {
  return `${horaSinCero(inicio)}–${horaSinCero(fin)}`;
}
