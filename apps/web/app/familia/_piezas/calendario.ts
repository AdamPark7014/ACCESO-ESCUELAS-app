/**
 * Lo que viene en el calendario del colegio.
 *
 * Dos preguntas distintas, dos rutas distintas, y ninguna se llamaba desde el
 * portal:
 *
 * 1. **¿Qué hay?** `GET /calendario` (`aula.controller.ts`) está abierto al
 *    TUTOR y ya le llega recortado: los eventos sin curso son del plantel y los
 *    ve todo el mundo; los de un curso, solo si es de un grupo de sus hijos
 *    (`lms.service.ts → eventosCalendario`). El recorte lo hace el servidor;
 *    aquí no se vuelve a decidir quién ve qué.
 * 2. **¿Mañana hay clases?** `GET /inasistencia/calendario` también admite al
 *    TUTOR y devuelve los días no laborables. Un padre no tenía forma de
 *    saberlo desde el portal, y es la pregunta de todos los domingos por la
 *    noche.
 *
 * ── El día de un evento es su día LOCAL ──
 *
 * `inicia` es ISO con hora. Un examen guardado como `2026-09-21T00:00:00Z` cae
 * el **20** de septiembre en el horario del centro de México. Aquí no se hace
 * ninguna aritmética de fechas con `getDate()`: se compara contra el día
 * escolar que `lib/reloj` calcula en la zona del colegio, que es la única forma
 * de que un papá de viaje no vea el día equivocado.
 */

import type { EventoCalendarioConCurso, NivelEscolar } from '@escuela/dominio';
import type { DiaSinClases } from '../../../lib/api';

export interface EventoProximo {
  id: string;
  titulo: string;
  inicia: string;
  /** El nombre del curso, o `null` cuando el evento es del plantel entero. */
  curso: string | null;
}

/**
 * Los eventos que aún no han pasado, del más cercano al más lejano.
 *
 * Se compara contra el instante actual y no contra el principio del día: un
 * examen de esta mañana a las nueve, a las once ya no es «lo que viene». La
 * ventana existe para que la lista no se llene con la excursión de junio.
 */
export function eventosProximos(
  eventos: readonly EventoCalendarioConCurso[],
  { dias = 30, ahora = new Date(), limite = 4 } = {},
): EventoProximo[] {
  const desde = ahora.getTime();
  const hasta = desde + dias * 86_400_000;

  return eventos
    .filter((e) => {
      const cuando = Date.parse(e.inicia);
      return Number.isFinite(cuando) && cuando >= desde && cuando <= hasta;
    })
    .sort((a, b) => a.inicia.localeCompare(b.inicia))
    .slice(0, limite)
    .map<EventoProximo>((e) => ({
      id: e.id,
      titulo: e.titulo,
      inicia: e.inicia,
      curso: e.curso?.nombre ?? null,
    }));
}

export interface DiaSinClasesProximo {
  id: string;
  /** «YYYY-MM-DD» en el calendario del colegio. */
  fecha: string;
  motivo: string;
  /** `null` = no abre para nadie. Con nivel, solo para ese. */
  nivel: NivelEscolar | null;
  /** 0 = hoy, 1 = mañana. */
  enDias: number;
}

/**
 * Los próximos días en que el plantel no abre, para los niveles que le tocan.
 *
 * `nivel: null` en la fila significa «todo el colegio» y le sirve a cualquier
 * familia. Con nivel, solo se le enseña a quien tenga un hijo en ese nivel: a
 * la madre de un niño de preescolar no le importa que secundaria tenga consejo
 * técnico, y decírselo la hace dudar de si mañana lleva al suyo o no.
 *
 * Las fechas se comparan como cadenas «YYYY-MM-DD», que es como llegan del
 * servidor y como `fechaEscolarDeHoy()` devuelve el día del colegio. Es
 * deliberado: convertirlas a `Date` para compararlas es cómo se cuela el fallo
 * de la zona horaria.
 */
export function diasSinClasesProximos(
  dias: readonly DiaSinClases[],
  nivelesDeLaFamilia: readonly NivelEscolar[],
  { hoy, limite = 3 }: { hoy: string; limite?: number },
): DiaSinClasesProximo[] {
  const mios = new Set(nivelesDeLaFamilia);

  return dias
    .filter((d) => d.fecha >= hoy)
    .filter((d) => d.nivel === null || mios.has(d.nivel))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .slice(0, limite)
    .map<DiaSinClasesProximo>((d) => ({
      id: d.id,
      fecha: d.fecha,
      motivo: d.motivo,
      nivel: d.nivel,
      enDias: diferenciaEnDias(hoy, d.fecha),
    }));
}

/**
 * Cuántos días de calendario hay entre dos «YYYY-MM-DD».
 *
 * Se hace a mediodía UTC a propósito: sumar 86 400 000 milisegundos sobre
 * medianoche cruza mal los cambios de horario, y a mediodía sobra margen para
 * que ninguna hora de verano mueva el día.
 */
function diferenciaEnDias(desde: string, hasta: string): number {
  const a = Date.parse(`${desde}T12:00:00.000Z`);
  const b = Date.parse(`${hasta}T12:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** «hoy» / «mañana» / «el jueves 12». Lo demás lo pone la pantalla. */
export function cuandoEnPalabras(enDias: number): string | null {
  if (enDias === 0) return 'hoy';
  if (enDias === 1) return 'mañana';
  return null;
}
