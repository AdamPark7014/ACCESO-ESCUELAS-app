/**
 * «¿Mi hijo llegó hoy?» — la única pregunta que el portal tiene que contestar
 * bien. Esto lo decide, sin React y sin pintar nada, para que la regla se
 * pueda leer entera en una pantalla y discutir.
 *
 * ── Lo que la API nos da y lo que NO ──
 *
 * `GET /asistencia?fecha=` devuelve marcajes crudos: `ocurrioEn` y `sentido`.
 * NO devuelve la clasificación del paso (`ENTRADA` / `RETARDO` / `SALIDA`),
 * aunque el dominio del servidor sabe calcularla. Tampoco devuelve una fila
 * por alumno: si el niño no pasó, sencillamente no hay marcaje. Así que
 * «no llegó» es la ausencia de dato, y hay que tener cuidado con eso: la
 * ausencia también aparece cuando el lector está caído.
 *
 * ── Tres verdades que la pantalla no puede tapar ──
 *
 * 1. **Hoy no hay salidas hasta las 14:00.** No porque falte el dato: es que
 *    todavía no ha pasado. Sin entrada de salida, lo correcto es «no se ha
 *    registrado su salida», jamás «sigue en la escuela» — de eso no tenemos
 *    prueba, solo tenemos la prueba de que entró.
 * 2. **El sentido puede ser `DESCONOCIDO`.** La puerta lo trae de la config
 *    local; si nadie la configuró, el torniquete registra el paso sin decir
 *    hacia dónde. Se dice tal cual en vez de adivinar.
 * 3. **Antes de la hora de entrada, «no ha llegado» no es una alarma.** A las
 *    7:05 medio colegio no ha llegado y eso es normal.
 */

import type { MarcajeAsistencia } from '@escuela/dominio';
import { MINUTO_LIMITE_ENTRADA, esFinDeSemana, hora, minutosDelDia } from '../../../lib/reloj';

export type EstadoDelDia =
  /** No hay ningún marcaje suyo hoy. */
  | {
      tipo: 'sin-paso';
      /** false mientras la jornada todavía no cierra: no es para preocuparse. */
      esperado: boolean;
      finDeSemana: boolean;
    }
  /** Entró y no consta que haya salido. */
  | { tipo: 'dentro'; entrada: string; retardo: Puntualidad }
  /** Entró y salió (o al menos consta la salida). */
  | { tipo: 'salio'; entrada: string | null; salida: string; retardo: Puntualidad }
  /** Hubo paso pero la puerta no dijo si era entrada o salida. */
  | { tipo: 'paso-sin-sentido'; cuando: string };

/**
 * Si llegó tarde, si llegó a tiempo, o si nadie lo ha juzgado.
 *
 * El tercer valor no es un capricho: `clasificacion: null` significa «este
 * paso nunca pasó por el motor», no «puntual». Decirle a una madre que su
 * hijo llegó bien cuando nadie lo ha comprobado es inventar, y esta pantalla
 * ya inventaba bastante.
 */
export type Puntualidad = 'puntual' | 'retardo' | 'sin-juzgar';

/**
 * La puntualidad la decide el SERVIDOR, con la jornada del nivel del alumno.
 *
 * Esto comparaba contra `MINUTO_LIMITE_ENTRADA`, una sola constante de las
 * 8:00 aplicada a los cuatro niveles. En un colegio con horarios escalonados
 * —que es cualquiera— eso miente en las dos direcciones, y le miente al papá
 * sobre su propio hijo:
 *
 *   · Preescolar entra hasta las 8:45. Un niño de las 8:20 llega puntual y a
 *     su mamá le aparecía «retardo».
 *   · Secundaria cierra a las 7:15. Un chico de las 7:30 sí llegó tarde, y el
 *     portal se lo daba por bueno.
 *
 * El marcaje ya trae `clasificacion`, sellada por el motor en el momento del
 * paso y con la jornada que regía entonces. Es la misma corrección que se hizo
 * en la pantalla de asistencia; aquí faltaba, y aquí importa más, porque lo
 * lee quien paga.
 */
function puntualidadDe(entrada: MarcajeAsistencia | undefined): Puntualidad {
  if (!entrada) return 'puntual';
  if (entrada.clasificacion === 'RETARDO') return 'retardo';
  if (entrada.clasificacion === 'ENTRADA') return 'puntual';
  // `null` (nunca juzgado) y `NINGUNA` (juzgado y no cuenta) no son puntual.
  return 'sin-juzgar';
}

/**
 * Estado del día de UN alumno a partir de sus marcajes de hoy.
 * `marcajes` puede venir en cualquier orden; aquí se ordena.
 */
export function estadoDelDia(
  marcajes: MarcajeAsistencia[],
  ahora: Date = new Date(),
): EstadoDelDia {
  const orden = [...marcajes].sort((a, b) => a.ocurrioEn.localeCompare(b.ocurrioEn));

  // La primera entrada es la buena: si el niño vuelve a pasar el rostro a las
  // 10, la hora de llegada sigue siendo la de las 7:45.
  const entrada = orden.find((m) => m.sentido === 'ENTRADA');
  // La última salida, en cambio: si salió al recreo y volvió, lo que cuenta
  // para «ya se fue» es la más reciente.
  const salida = [...orden].reverse().find((m) => m.sentido === 'SALIDA');

  if (!entrada && !salida) {
    const sinSentido = orden.find((m) => m.sentido === 'DESCONOCIDO');
    if (sinSentido) return { tipo: 'paso-sin-sentido', cuando: hora(sinSentido.ocurrioEn) };

    const minutosAhora = minutosDelDia(ahora.toISOString());
    return {
      tipo: 'sin-paso',
      esperado: minutosAhora > MINUTO_LIMITE_ENTRADA,
      finDeSemana: esFinDeSemana(ahora),
    };
  }

  const retardo = puntualidadDe(entrada);

  if (salida) {
    return {
      tipo: 'salio',
      entrada: entrada ? hora(entrada.ocurrioEn) : null,
      salida: hora(salida.ocurrioEn),
      retardo,
    };
  }

  return { tipo: 'dentro', entrada: hora(entrada!.ocurrioEn), retardo };
}

/** Agrupa los marcajes del día por alumno. Una sola pasada. */
export function marcajesPorAlumno(
  marcajes: MarcajeAsistencia[],
): Map<string, MarcajeAsistencia[]> {
  const mapa = new Map<string, MarcajeAsistencia[]>();
  for (const m of marcajes) {
    const previos = mapa.get(m.alumnoId);
    if (previos) previos.push(m);
    else mapa.set(m.alumnoId, [m]);
  }
  return mapa;
}
