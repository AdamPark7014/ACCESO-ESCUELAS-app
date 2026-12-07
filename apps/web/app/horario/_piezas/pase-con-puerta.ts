import type { EstadoClase, EstadoEnPuerta, PaseDeClase } from '../../../lib/api';

/**
 * Pase en un toque (Tanda 1, boceto aprobado por Adam el 07-12-2026). La puerta solo sugiere:
 * nada se guarda hasta que el maestro toca «Guardar pase».
 */
type AlumnoDelPase = PaseDeClase['alumnos'][number];

export interface ResumenDePuerta {
  dentro: number;
  sinEntrada: number;
  salio: number;
  /** Paso sin sentido después de otro: no se sabe si está. Va con «salió» en «Revisa estos». */
  inciertos: number;
}

export function resumenDePuerta(alumnos: readonly AlumnoDelPase[]): ResumenDePuerta {
  const r: ResumenDePuerta = { dentro: 0, sinEntrada: 0, salio: 0, inciertos: 0 };
  for (const a of alumnos) {
    if (a.puerta === 'DENTRO') r.dentro++;
    else if (a.puerta === 'SIN_ENTRADA') r.sinEntrada++;
    else if (a.puerta === 'SALIO') r.salio++;
    else if (a.puerta === 'INCIERTO') r.inciertos++;
  }
  return r;
}

/** Quienes el maestro debe mirar (todo lo que no es «dentro»), en el orden del boceto: sin entrada primero. */
export function porRevisar(alumnos: readonly AlumnoDelPase[]): { revisa: AlumnoDelPase[]; dentro: AlumnoDelPase[] } {
  const peso: Record<EstadoEnPuerta, number> = { SIN_ENTRADA: 0, SALIO: 1, INCIERTO: 2, DENTRO: 3 };
  const revisa = alumnos.filter((a) => a.puerta && a.puerta !== 'DENTRO').sort((x, y) => peso[x.puerta!] - peso[y.puerta!]);
  return { revisa, dentro: alumnos.filter((a) => a.puerta === 'DENTRO') };
}

/**
 * «Todos presentes menos N»: dentro → presente, sin entrada → falta, y quien salió (o no se sabe)
 * queda sin marcar para que decida el maestro. Una marca ya guardada antes no se pisa.
 */
export function aplicarPuerta(
  alumnos: readonly AlumnoDelPase[],
  marcas: Readonly<Record<string, EstadoClase | null>>,
): Record<string, EstadoClase | null> {
  const out: Record<string, EstadoClase | null> = { ...marcas };
  for (const a of alumnos) {
    if (a.estado) continue;
    if (a.sugerido) out[a.id] = a.sugerido;
    else if (a.puerta === 'SALIO' || a.puerta === 'INCIERTO') out[a.id] = null;
  }
  return out;
}

/** Cuántos quedan sin decidir; «Guardar pase» espera a que sean 0. */
export function sinDecidir(alumnos: readonly AlumnoDelPase[], marcas: Readonly<Record<string, EstadoClase | null>>): number {
  return alumnos.filter((a) => !marcas[a.id]).length;
}

/** Texto bajo el nombre: «entró 7:18», «sin entrada hoy», «salió 9:40 · decide tú». */
export function detalleDePuerta(a: AlumnoDelPase): string | null {
  switch (a.puerta) {
    case 'DENTRO':
      return a.horaEntrada ? `entró ${sinCero(a.horaEntrada)}` : 'dentro del plantel';
    case 'SIN_ENTRADA':
      return 'sin entrada hoy';
    case 'SALIO':
      return a.horaSalida ? `salió ${sinCero(a.horaSalida)} · decide tú` : 'salió · decide tú';
    case 'INCIERTO':
      return 'la puerta no lo deja claro · decide tú';
    default:
      return null;
  }
}

/** «07:18» → «7:18», como en el boceto. */
function sinCero(hora: string): string {
  return hora.replace(/^0(\d):/, '$1:');
}

/** El botón dice cuántos quedan en falta. */
export function textoBotonPuerta(r: ResumenDePuerta): string {
  return r.sinEntrada === 0 ? 'Todos presentes' : `Todos presentes menos ${r.sinEntrada}`;
}
