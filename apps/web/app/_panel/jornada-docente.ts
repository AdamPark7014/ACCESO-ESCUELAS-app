/**
 * «Mi jornada»: lo que un maestro abre por la mañana, resuelto sin React.
 *
 * QuillSlate ya no califica ni lleva clases (11-12-2026). Lo que le sirve al maestro es saber, de
 * SUS alumnos, quién ya cruzó el torniquete hoy y quién no, para avisar en caseta o con la familia;
 * y si el lector no lo vio pero el niño está en el salón, marcarlo presente a mano (con motivo).
 *
 * ── De dónde sale todo ──
 *
 * Ni un cálculo nuevo. La matrícula es `GET /asistencia/roster` y los pasos del día son
 * `GET /asistencia?fecha=`: para un DOCENTE el servidor ya los recorta a sus grupos
 * vigentes. Cada alumno se convierte en un estado con la misma regla que la pantalla de
 * Entradas (`construirPase`, que lee la `clasificacion` del paso y nunca la deduce), así
 * que la portada del maestro y la de dirección no pueden contradecirse.
 *
 * ── La regla de la hora ──
 *
 * «Sin registro» a las 6:40 de la mañana no es una falta: la entrada todavía no cierra.
 * Pintarlo en rojo enseña al maestro a ignorar el rojo. Por eso todo lo que alarma
 * (el rojo de «Sin registro» y el aviso de lector callado) espera a que cierre la entrada
 * del nivel más temprano de los grupos del maestro, y sin esa hora —la jornada no se pudo
 * leer— no alarma nada: callar es lo seguro, afirmar una falta sin poder probarla no.
 */

import type { JornadaDelPlantel, MarcajeAsistencia, NivelEscolar } from '@escuela/dominio';

import { numero } from '../../lib/formato';
import { hhmmLegible, minutosDeHhMm, minutosDelDia } from '../../lib/reloj';
import {
  SIN_GRUPO,
  construirPase,
  porGrupo,
  type AlumnoEnLista,
  type EstadoAsistencia,
  type FilaPase,
} from '../asistencia/_piezas/entradas-del-dia';

export { SIN_GRUPO };
export type { AlumnoEnLista, EstadoAsistencia, FilaPase };

/** Mínimo de alumnos para señalar un grupo callado. Con cuatro, faltar los cuatro es normal. */
export const MINIMO_PARA_SOSPECHAR = 5;

/** Lo que ve el maestro de un grupo: sus cifras y sus alumnos, los que piden atención arriba. */
export interface GrupoDeLaJornada {
  id: string;
  nombre: string;
  nivel: NivelEscolar | null;
  /** Alumnos activos del grupo. El denominador. */
  esperados: number;
  /** Con entrada registrada (no cuenta un paso que el motor descartó). */
  conEntrada: number;
  /** Sin ningún paso hoy. */
  sinRegistro: number;
  retardos: number;
  /** El torniquete habló pero ese paso no cuenta como entrada. */
  descartados: number;
  alumnos: FilaPase[];
}

export interface JornadaDelDocente {
  alumnos: number;
  /** Alumnos con entrada registrada, de todos sus grupos. */
  conEntrada: number;
  /** Los que todavía no tienen entrada: sin registro más los de paso descartado. */
  sinEntrada: number;
  retardos: number;
  grupos: GrupoDeLaJornada[];
}

/**
 * Los grupos del maestro con el estado de cada alumno.
 *
 * Dentro del grupo los que piden atención van primero (sin registro, retardo…) y después
 * los que entraron, por nombre; entre grupos, el orden escolar de `porGrupo`.
 */
export function armarJornada(
  alumnos: readonly AlumnoEnLista[],
  marcajes: readonly MarcajeAsistencia[],
): JornadaDelDocente {
  const pase = construirPase(alumnos, marcajes);
  const resumen = new Map(porGrupo(pase).map((g) => [g.id, g]));

  const grupos = [...resumen.values()].map<GrupoDeLaJornada>((g) => ({
    id: g.id,
    nombre: g.grupo,
    nivel: g.nivel,
    esperados: g.esperados,
    conEntrada: g.presentes,
    sinRegistro: g.faltas,
    retardos: g.retardos,
    descartados: g.descartados,
    alumnos: pase
      .filter((f) => (f.grupoId ?? SIN_GRUPO) === g.id)
      .sort((a, b) => a.ordenEstado - b.ordenEstado || a.alumno.localeCompare(b.alumno, 'es')),
  }));

  const esperados = grupos.reduce((t, g) => t + g.esperados, 0);
  const conEntrada = grupos.reduce((t, g) => t + g.conEntrada, 0);
  return {
    alumnos: esperados,
    conEntrada,
    sinEntrada: esperados - conEntrada,
    retardos: grupos.reduce((t, g) => t + g.retardos, 0),
    grupos,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   La hora de cierre de la entrada
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * La hora («HH:MM») a la que cierra la entrada más temprana de los niveles dados.
 *
 * Es la más temprana y no la de cada grupo porque la portada junta a todos: mientras
 * algún nivel del maestro todavía está dentro de su ventana, «sin registro» puede ser
 * solo que aún no llega. `null` si no hay jornada o ningún nivel trae hora válida.
 */
export function cierreDeEntrada(
  jornada: JornadaDelPlantel | null,
  niveles: readonly (NivelEscolar | null)[],
): string | null {
  if (!jornada) return null;
  const buscados = new Set(niveles.filter((n): n is NivelEscolar => n !== null));
  const horas = jornada.niveles
    .filter((n) => buscados.has(n.nivel))
    .map((n) => n.entradaHasta)
    .filter((h) => minutosDeHhMm(h) !== null)
    .sort((a, b) => (minutosDeHhMm(a) ?? 0) - (minutosDeHhMm(b) ?? 0));
  return horas[0] ?? null;
}

/**
 * ¿Ya pasó la hora de cierre? `null` cuando no se sabe (sin hora de cierre): quien lo lea
 * no debe alarmar ni mostrar como falta lo que no puede probar.
 */
export function yaCerroLaEntrada(cierre: string | null, ahora: Date = new Date()): boolean | null {
  const limite = cierre ? minutosDeHhMm(cierre) : null;
  if (limite === null) return null;
  return minutosDelDia(ahora.toISOString()) >= limite;
}

/* ══════════════════════════════════════════════════════════════════════════
   Cómo se llama cada estado, y de qué color
   ══════════════════════════════════════════════════════════════════════════ */

export type TonoDeEstado = 'permitido' | 'denegado' | 'retardo' | 'silencioso';

/**
 * El rótulo y el tono de un alumno. `yaCerro` solo cambia al que no tiene ningún paso:
 * antes del cierre es «Aún no entra» y en gris; después, «Sin registro» y en rojo.
 */
export function pintaDeEstado(
  estado: EstadoAsistencia,
  yaCerro: boolean | null,
): { texto: string; tono: TonoDeEstado } {
  switch (estado) {
    case 'FALTA':
      return yaCerro === true
        ? { texto: 'Sin registro', tono: 'denegado' }
        : { texto: 'Aún no entra', tono: 'silencioso' };
    case 'RETARDO':
      return { texto: 'Entró tarde', tono: 'retardo' };
    case 'DESCARTADO':
      return { texto: 'Lectura fallida', tono: 'silencioso' };
    case 'SIN_CLASIFICAR':
      return { texto: 'Entró', tono: 'permitido' };
    case 'MARCADO_A_MANO':
      return { texto: 'Entrada a mano', tono: 'permitido' };
    case 'SIN_ENTRADA':
      return { texto: 'Solo salida', tono: 'silencioso' };
    case 'PRESENTE':
      return { texto: 'Entró', tono: 'permitido' };
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   ¿Hay un lector callado detrás de estas faltas?
   ══════════════════════════════════════════════════════════════════════════ */

export type VeredictoLector =
  | { tipo: 'NINGUNO' }
  | { tipo: 'SIN_SENAL' }
  | { tipo: 'GRUPOS_CALLADOS'; grupos: GrupoDeLaJornada[] };

/**
 * Un lector caído se ve exactamente igual que un grupo que no vino, y confundirlos cuesta
 * veinte llamadas a veinte familias. La firma del lector muerto es un grupo entero sin un
 * solo paso mientras el resto de los grupos del maestro sí registra.
 *
 * - Solo se opina con la entrada ya cerrada (`yaCerro === true`).
 * - Se ignoran los grupos de menos de {@link MINIMO_PARA_SOSPECHAR} alumnos.
 * - `descartados > 0` prueba que el torniquete habló: ese grupo no está callado.
 * - Si NINGÚN grupo registró, o en el resto no entró ni la mitad, no se puede distinguir una
 *   avería de un día sin clases: se dice «sin señal» y no se señala a un grupo.
 */
export function sospechaDeLector(
  grupos: readonly GrupoDeLaJornada[],
  yaCerro: boolean | null,
): VeredictoLector {
  if (yaCerro !== true) return { tipo: 'NINGUNO' };
  const grandes = grupos.filter((g) => g.esperados >= MINIMO_PARA_SOSPECHAR);
  const hablo = (g: GrupoDeLaJornada) => g.conEntrada > 0 || g.descartados > 0;
  const callados = grandes.filter((g) => !hablo(g));
  if (callados.length === 0) return { tipo: 'NINGUNO' };

  const resto = grandes.filter(hablo);
  if (resto.length === 0) return { tipo: 'SIN_SENAL' };

  const esperados = resto.reduce((t, g) => t + g.esperados, 0);
  const entraron = resto.reduce((t, g) => t + g.conEntrada, 0);
  if (esperados === 0 || entraron / esperados < 0.5) return { tipo: 'SIN_SENAL' };

  return { tipo: 'GRUPOS_CALLADOS', grupos: callados };
}

/* ══════════════════════════════════════════════════════════════════════════
   Filtro de la lista
   ══════════════════════════════════════════════════════════════════════════ */

export type FiltroDeAlumnos = 'todos' | 'sin-entrar' | 'con-retardo';

/** ¿Este alumno pasa el filtro? «Sin entrar» incluye al de la lectura fallida: tampoco consta que entrara. */
export function pasaElFiltro(f: FilaPase, filtro: FiltroDeAlumnos): boolean {
  switch (filtro) {
    case 'todos':
      return true;
    case 'sin-entrar':
      return f.estado === 'FALTA' || f.estado === 'DESCARTADO';
    case 'con-retardo':
      return f.estado === 'RETARDO';
  }
}

/* ── La línea bajo el titular ──────────────────────────────────────────── */

const unoOVarios = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/**
 * Dice lo que falta y, antes del cierre, que todavía no es tarde. Una sola frase, sin tecnicismos.
 *
 * Antes de que cierre la entrada «faltan» es una espera; después ya es un hecho y se dice como lo
 * dice la pantalla de Entradas: «sin registro de entrada».
 */
export function fraseDePendientes(
  sinEntrar: number,
  retardos: number,
  yaCerro: boolean | null,
  cierre: string | null,
): string {
  const tarde =
    retardos > 0 ? ` · ${numero(retardos)} ${unoOVarios(retardos, 'entró tarde', 'entraron tarde')}` : '';
  if (sinEntrar === 0) return `Todos tus alumnos ya entraron${tarde}.`;
  if (yaCerro === true) {
    return `${numero(sinEntrar)} ${unoOVarios(sinEntrar, 'alumno sin registro de entrada', 'alumnos sin registro de entrada')}${tarde}.`;
  }
  const faltan = `${unoOVarios(sinEntrar, 'Falta', 'Faltan')} ${numero(sinEntrar)} por entrar`;
  if (yaCerro === false && cierre) {
    // `hhmmLegible` ya termina en punto («7:15 a.m.»): no se le pega otro.
    const hora = hhmmLegible(cierre);
    return `${faltan}${tarde}. La entrada cierra a las ${hora}${hora.endsWith('.') ? '' : '.'}`;
  }
  return `${faltan}${tarde}.`;
}

/**
 * ¿A este alumno se le ofrece «Marcar presente»? A quien no tiene ningún paso y a quien el lector descartó: ahí el
 * sistema no sabe si vino y el maestro sí. Un alumno con entrada (del torniquete o a mano) no se vuelve a marcar,
 * y uno con solo salida ya consta que estuvo.
 */
export function sePuedeMarcarPresente(estado: EstadoAsistencia): boolean {
  return estado === 'FALTA' || estado === 'DESCARTADO';
}

/** El servidor exige un motivo de al menos tres letras; la pantalla no debe ir más floja. */
export const MINIMO_MOTIVO = 3;

export function motivoValido(motivo: string): boolean {
  return motivo.trim().length >= MINIMO_MOTIVO;
}

/** Qué se le dice al maestro cuando el servidor contestó. Singular y plural, y honesto si no se avisó. */
export function textoDeResultado(
  nombre: string,
  r: { creados: number; yaTenianPaso: number; familiasAvisadas: number },
): string {
  if (r.creados === 0 && r.yaTenianPaso > 0) return `${nombre} ya tenía registro de hoy: no se duplicó.`;
  if (r.creados === 0) return `No se registró a ${nombre}.`;
  return r.familiasAvisadas > 0
    ? `${nombre} quedó presente. Se avisó a su familia.`
    : `${nombre} quedó presente.`;
}
