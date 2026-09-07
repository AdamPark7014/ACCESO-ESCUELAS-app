/**
 * Las calificaciones del hijo, dichas de forma que signifiquen algo.
 *
 * ── El defecto que esto cierra ──
 *
 * La portada decía «Promedio 82». Un entero, sin materias, sin periodo y sin
 * decir de dónde salía. `GET /alumnos/:id/calificaciones` desglosa por materia
 * y `GET /ciclos/:c/alumnos/:a/promedios` da el promedio de cada periodo y el
 * final del ciclo **ponderado por el peso de cada periodo**; los dos admiten al
 * TUTOR y ninguno se llamaba desde el portal.
 *
 * ── La regla que no se negocia ──
 *
 * **Todo promedio que se enseñe al lado de las faltas se acota al mismo
 * tramo.** `Calificacion` guarda todos los periodos y todos los ciclos, y
 * promediarlos enteros produce exactamente el mensaje que ya salió una vez:
 * «3 faltas este bimestre; promedio 82», con el 82 calculado sobre la vida
 * escolar completa. Son dos ventanas distintas pegadas y el papá no tiene cómo
 * notarlo. Por eso `promedioDelTramo` **exige** la clave del periodo y devuelve
 * `null` cuando no la hay, en vez de caer en «promedia lo que sea».
 *
 * El mismo error se corrigió en el servidor, en el digest semanal.
 */

import type { CalificacionConCurso } from '@escuela/dominio';
import type { BoletaDelPortal, PromediosDelCiclo } from '../../../lib/api';

/** Una materia con lo que lleva el hijo en el periodo que se está mirando. */
export interface MateriaDelHijo {
  cursoId: string;
  materia: string;
  valor: number;
  /** Lo que escribió el maestro. Cadena vacía = no escribió nada. */
  comentario: string;
  aprobada: boolean;
}

/** Debajo de esto la boleta lo marca como materia a recuperar. */
export const APROBATORIA = 60;

/**
 * Las materias del tramo, de la más baja a la más alta.
 *
 * De peor a mejor y no alfabético: lo que un papá abre esto a buscar es qué
 * materia lleva mal, y ponerla la séptima de la lista es esconderla. Con
 * empate manda el nombre, para que el orden no baile entre dos visitas.
 *
 * `clave` es el `PeriodoEvaluacion.nombre`, que es la cadena con la que se
 * guarda `Calificacion.periodo`. Sin ella se devuelve la lista vacía: es
 * preferible que la pantalla diga «todavía no hay nada de este periodo» a que
 * mezcle el bimestre de ahora con el de hace dos años.
 */
export function materiasDelTramo(
  calificaciones: readonly CalificacionConCurso[],
  clave: string | null,
): MateriaDelHijo[] {
  if (!clave) return [];
  return calificaciones
    .filter((c) => c.periodo === clave)
    .map<MateriaDelHijo>((c) => ({
      cursoId: c.cursoId,
      materia: c.curso?.nombre ?? 'Materia',
      valor: c.valor,
      comentario: c.comentario ?? '',
      aprobada: c.valor >= APROBATORIA,
    }))
    .sort((a, b) => a.valor - b.valor || a.materia.localeCompare(b.materia, 'es-MX'));
}

/**
 * El promedio de UN tramo, o `null`.
 *
 * `null` significa dos cosas distintas y las dos se dicen igual en pantalla
 * —«todavía no hay calificaciones»—: que no se sabe de qué periodo hablamos, o
 * que en ese periodo aún no le han capturado ninguna. Las dos son «no hay
 * número», y ninguna de las dos autoriza a enseñar el promedio de otra cosa.
 */
export function promedioDelTramo(
  calificaciones: readonly CalificacionConCurso[],
  clave: string | null,
): number | null {
  const materias = materiasDelTramo(calificaciones, clave);
  if (materias.length === 0) return null;
  return materias.reduce((s, m) => s + m.valor, 0) / materias.length;
}

/** Qué periodos hay en lo capturado, en el orden en que se guardaron. */
export function periodosCapturados(
  calificaciones: readonly CalificacionConCurso[],
): string[] {
  return [...new Set(calificaciones.map((c) => c.periodo))];
}

/** Una boleta publicada, lista para pintar. */
export interface BoletaDelHijoVista {
  id: string;
  alumnoId: string;
  periodo: string;
  ciclo: string;
  cicloId: string;
  publicadaEn: string | null;
  promedio: number | null;
  materias: number;
  /** Las filas congeladas de la boleta, de la más baja a la más alta. */
  desglose: MateriaDelHijo[];
}

/**
 * Las boletas de un hijo, de la más reciente a la más vieja.
 *
 * `GET /boletas` le devuelve al TUTOR **solo las publicadas** y las de todos
 * sus hijos de una vez, así que la portada las pide una sola vez y aquí se
 * reparten. Eso es lo que sustituye a la petición de calificaciones por hijo
 * que la portada hacía: una llamada en lugar de tres.
 *
 * El `promedio` no está guardado en ninguna columna: el servidor lo deriva del
 * `snapshot` al leer (`calificaciones.service.ts → conPromedio`), para que no
 * pueda quedarse viejo si alguien recaptura.
 */
export function boletasDelHijo(
  boletas: readonly BoletaDelPortal[],
  alumnoId: string,
): BoletaDelHijoVista[] {
  return boletas
    .filter((b) => b.alumnoId === alumnoId)
    .map<BoletaDelHijoVista>((b) => ({
      id: b.id,
      alumnoId: b.alumnoId,
      periodo: b.periodoEval?.nombre ?? b.periodo,
      ciclo: b.ciclo?.nombre ?? '',
      cicloId: b.cicloId,
      publicadaEn: b.publicadaEn,
      promedio: b.promedio,
      materias: b.materias,
      desglose: (Array.isArray(b.snapshot) ? b.snapshot : [])
        .map<MateriaDelHijo>((e) => ({
          cursoId: e.cursoId,
          materia: e.cursoNombre,
          valor: e.valor,
          comentario: e.comentario ?? '',
          aprobada: e.valor >= APROBATORIA,
        }))
        .sort((a, b2) => a.valor - b2.valor || a.materia.localeCompare(b2.materia, 'es-MX')),
    }))
    .sort((a, b) => String(b.publicadaEn ?? '').localeCompare(String(a.publicadaEn ?? '')));
}

/**
 * Un `cicloId` sacado de una boleta publicada de ese hijo.
 *
 * La otra puerta —además del cargo— por la que un tutor puede enterarse de qué
 * ciclo es el suyo sin poder pedir `GET /ciclos`, que le está vedado.
 */
export function cicloDeBoleta(
  boletas: readonly BoletaDelPortal[],
  alumnoId: string,
): string | null {
  return boletasDelHijo(boletas, alumnoId)[0]?.cicloId ?? null;
}

/** Cómo se le cuenta al papá el promedio del ciclo entero. */
export interface CierreDelCiclo {
  /** Los periodos con nota, en el orden del catálogo. */
  periodos: Array<{ nombre: string; promedio: number | null; peso: number; cerrado: boolean }>;
  /** El final ponderado, o `null` si el servidor no lo pudo calcular. */
  final: number | null;
  /**
   * Por qué no hay final, dicho para una madre y no para un administrador.
   * `null` cuando sí lo hay.
   */
  porQueNoHayFinal: string | null;
}

/**
 * El cierre del ciclo, traducido.
 *
 * El servidor se niega a dar un final cuando los pesos de los periodos no
 * suman 1 —es correcto: una media ponderada con pesos que suman 0,8 no
 * significa nada— y lo explica con «Los pesos del ciclo suman 0.8». Eso es
 * cierto y no es para el papá: la frase menciona una decisión de configuración
 * del colegio que él no puede tocar ni entender. Aquí se cambia por lo único
 * que necesita saber, que es que todavía no hay calificación final y que no es
 * culpa suya ni de su hijo.
 */
export function cierreDelCiclo(p: PromediosDelCiclo | null): CierreDelCiclo | null {
  if (!p) return null;

  const periodos = p.periodos.map((x) => ({
    nombre: x.nombre,
    promedio: x.promedio,
    peso: x.peso,
    cerrado: x.cerrado,
  }));

  const conNota = periodos.filter((x) => x.promedio !== null).length;
  const final = p.final?.valor ?? null;

  const porQueNoHayFinal =
    final !== null
      ? null
      : conNota === 0
        ? 'Todavía no le han puesto calificaciones en este ciclo.'
        : p.ponderacion?.cuadra === false
          ? // Nada de «los pesos suman 0.8»: eso es un ajuste del colegio.
            'La calificación final del ciclo todavía no se puede calcular. El colegio tiene que terminar de configurar cuánto vale cada periodo; pregúntalo en la dirección si te hace falta.'
          : 'La calificación final sale cuando terminen todos los periodos del ciclo.';

  return { periodos, final, porQueNoHayFinal };
}
