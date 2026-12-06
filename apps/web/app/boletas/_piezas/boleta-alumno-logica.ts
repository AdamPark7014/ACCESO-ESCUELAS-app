import {
  ETIQUETA_DE_RESULTADO,
  gradoDeGrupo,
  presentacionDeBoleta,
  resultadoDeCalificacion,
  type BoletaConSnapshot,
  type PresentacionDeBoleta,
  type ResultadoDeMateria,
} from '@escuela/dominio';
import type { Modulo } from '@escuela/diseno';

import { comoCalificacion, entradasDe, promedioDe } from './escala';

/**
 * Lo puro de «Mi boleta» del alumno con cuenta propia (decisión de Adam, 05-12-2026 19:59 UTC: todos los niveles).
 *
 * Qué versión le toca lo decide el dominio (`presentacionDeBoleta`: nivel y grado); aquí solo se arma lo que las
 * versiones visuales pintan: la materia con su ícono y su color, el resultado con su carita, y la boleta que se
 * abre. La escala es la de siempre (0 a 100, 60 aprobatoria): la carita y el color son una lectura de ese mismo
 * número, no otro número.
 */

/** La boleta del alumno trae su grupo (con `grado`, que puede ser `null` en los grupos anteriores a la estructura). */
export type BoletaDelAlumno = BoletaConSnapshot & {
  alumno: { grupo?: { id: string; nombre: string; grado?: number | null } | null };
};

export type IconoDeMateria =
  | 'calculo'
  | 'lectura'
  | 'idioma'
  | 'ciencia'
  | 'sociedad'
  | 'arte'
  | 'musica'
  | 'deporte'
  | 'computo'
  | 'personal'
  | 'escuela';

export interface AspectoDeMateria {
  icono: IconoDeMateria;
  /** El color del módulo del sistema de diseño que se le presta a la materia (con su contraste ya resuelto). */
  modulo: Modulo;
}

const sinAcentos = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Reglas en orden: la primera que casa gana. «Educación física» va antes que «física» (ciencias), e «inglés» antes
 * que «lengua» (español).
 */
const REGLAS: ReadonlyArray<{ patron: RegExp; aspecto: AspectoDeMateria }> = [
  { patron: /educacion fisica|deporte|atletismo|gimnasia|futbol|natacion/, aspecto: { icono: 'deporte', modulo: 'dinero' } },
  { patron: /ingles|english|frances|aleman|idioma|lengua extranjera/, aspecto: { icono: 'idioma', modulo: 'avisos' } },
  { patron: /matem|aritmet|algebra|calculo|geometr|estadistica/, aspecto: { icono: 'calculo', modulo: 'aula' } },
  { patron: /espanol|lengua|lectura|escritura|comunicacion|literatura|redaccion|lenguaje/, aspecto: { icono: 'lectura', modulo: 'familias' } },
  { patron: /ciencia|biolog|fisica|quimica|natural|naturaleza|exploracion|ambiente|laboratorio/, aspecto: { icono: 'ciencia', modulo: 'asistencia' } },
  { patron: /historia|geograf|civica|etica|ciudadan|sociales|entidad|filosofia|derecho/, aspecto: { icono: 'sociedad', modulo: 'conducta' } },
  { patron: /musica|canto|\bcoro\b|ritmo/, aspecto: { icono: 'musica', modulo: 'horario' } },
  { patron: /\barte|dibujo|plastica|artistica|danza|teatro|pintura/, aspecto: { icono: 'arte', modulo: 'calendario' } },
  { patron: /computacion|tecnolog|informatica|robotica|programacion|digital/, aspecto: { icono: 'computo', modulo: 'panel' } },
  { patron: /desarrollo personal|socioemocional|convivencia|valores|tutoria|vida saludable|personal y social/, aspecto: { icono: 'personal', modulo: 'ajustes' } },
];

/** Los tonos que se reparten, por el nombre, a una materia que ninguna regla reconoce. */
const TONOS_DE_REPUESTO: readonly Modulo[] = ['aula', 'horario', 'alumnos', 'asistencia', 'familias', 'conducta', 'avisos'];

/**
 * El ícono y el color de una materia, por su nombre. Una que ninguna regla reconoce recibe el ícono de la escuela y
 * un tono que sale de su nombre (siempre el mismo para la misma materia).
 */
export function aspectoDeMateria(nombre: string): AspectoDeMateria {
  const limpio = sinAcentos(nombre);
  for (const r of REGLAS) if (r.patron.test(limpio)) return r.aspecto;
  let suma = 0;
  for (const c of limpio) suma = (suma * 31 + c.charCodeAt(0)) >>> 0;
  return { icono: 'escuela', modulo: TONOS_DE_REPUESTO[suma % TONOS_DE_REPUESTO.length]! };
}

/** La versión que le toca a quien trae esta boleta: su nivel y el grado de su grupo. */
export function presentacionDeLaBoleta(boleta: BoletaDelAlumno): PresentacionDeBoleta {
  return presentacionDeBoleta(boleta.alumno.nivel, gradoDeGrupo(boleta.alumno.grupo));
}

/**
 * La versión de «sus» boletas: la de la más reciente (el alumno es uno solo, y su nivel y su grupo son los mismos
 * en todas). `null` mientras no llega nada o si no hay ninguna publicada.
 */
export function presentacionDelAlumno(boletas: readonly BoletaDelAlumno[] | null): PresentacionDeBoleta | null {
  const reciente = boletasDelMasNuevoAlMasViejo(boletas ?? [])[0];
  return reciente ? presentacionDeLaBoleta(reciente) : null;
}

/** Las boletas publicadas, la más nueva primero. Las que no traen fecha de publicación van al final. */
export function boletasDelMasNuevoAlMasViejo<T extends { publicadaEn: string | null; periodo: string }>(
  boletas: readonly T[],
): T[] {
  return [...boletas].sort((a, b) => {
    const porFecha = (b.publicadaEn ?? '').localeCompare(a.publicadaEn ?? '');
    return porFecha !== 0 ? porFecha : b.periodo.localeCompare(a.periodo, 'es');
  });
}

/** La boleta que se abre: la que pide la dirección (`?boleta=`, que llega del aviso) o, si no, la más nueva. */
export function boletaQueSeAbre<T extends { id: string; publicadaEn: string | null; periodo: string }>(
  boletas: readonly T[],
  pedida?: string | null,
): T | null {
  const ordenadas = boletasDelMasNuevoAlMasViejo(boletas);
  return ordenadas.find((b) => b.id === pedida) ?? ordenadas[0] ?? null;
}

export interface MateriaParaPintar {
  id: string;
  nombre: string;
  valor: number;
  /** La cifra como se lee en la boleta: entera si lo es, un decimal si no. */
  cifra: string;
  resultado: ResultadoDeMateria | null;
  /** Lo que escribió el maestro; `null` si no escribió nada. */
  comentario: string | null;
  aspecto: AspectoDeMateria;
}

/** Las materias de la boleta en orden alfabético (lo conocido: no se pone arriba la más baja a un niño). */
export function materiasParaPintar(boleta: BoletaConSnapshot): MateriaParaPintar[] {
  return entradasDe(boleta)
    .filter((e) => Number.isFinite(e.valor))
    .map((e) => ({
      id: e.cursoId,
      nombre: e.cursoNombre,
      valor: e.valor,
      cifra: comoCalificacion(e.valor),
      resultado: resultadoDeCalificacion(e.valor),
      comentario: e.comentario?.trim() ? e.comentario.trim() : null,
      aspecto: aspectoDeMateria(e.cursoNombre),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** El resultado de la boleta entera: el de su promedio. `null` si no hay materias. */
export function resultadoDeLaBoleta(boleta: BoletaConSnapshot): { promedio: number; cifra: string; resultado: ResultadoDeMateria | null } | null {
  const promedio = promedioDe(entradasDe(boleta).filter((e) => Number.isFinite(e.valor)));
  if (promedio === null) return null;
  return { promedio, cifra: comoCalificacion(promedio), resultado: resultadoDeCalificacion(promedio) };
}

/** El primer nombre, para saludar al niño. */
export function primerNombre(nombreCompleto: string): string {
  return nombreCompleto.trim().split(/\s+/)[0] ?? '';
}

/** Cómo lo lee un lector de pantalla: «Matemáticas: Excelente, 92». */
export function frasePorMateria(m: Pick<MateriaParaPintar, 'nombre' | 'cifra' | 'resultado'>): string {
  return m.resultado ? `${m.nombre}: ${ETIQUETA_DE_RESULTADO[m.resultado]}, ${m.cifra}` : `${m.nombre}: ${m.cifra}`;
}
