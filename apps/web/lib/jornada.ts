'use client';

import * as React from 'react';
import type { JornadaDelPlantel, JornadaEscolar, NivelEscolar } from '@escuela/dominio';

import { jornadaEscolar } from './api';
import { hhmmLegible } from './reloj';

/**
 * La jornada del plantel, del lado del navegador.
 *
 * ── Por qué esto vive en `lib/` y no dentro de una pantalla ──
 *
 * Nació en `app/asistencia/_piezas/jornada.ts` sirviendo a las dos pantallas
 * de asistencia, y su nota decía que por eso no vivía dentro de ninguna de las
 * dos. Ahora lo necesita una tercera que no es de asistencia y que además la
 * abre otro rol: **el portal del papá**. Un `import` de `app/familia` a
 * `app/asistencia/_piezas` ataría el portal a la carpeta de una pantalla que
 * un TUTOR no puede ni abrir, así que lo compartido baja aquí, al lado de
 * `api.ts` y `reloj.ts`, que es de donde ya tira todo el mundo.
 *
 * En `app/asistencia/_piezas/jornada.ts` se quedó lo que solo sirve para
 * **cambiar** la jornada —permisos de escritura, rangos de días y tandas de la
 * reclasificación—, porque eso no lo hace nadie más.
 *
 * ── Lo que este archivo NO hace ──
 *
 * No decide nada. La autoridad sobre la puntualidad es el motor del servidor,
 * que ya emitió su veredicto marcaje a marcaje en `clasificacion`. Esto solo
 * sabe **decir en voz alta con qué regla lo emitió**. Si alguna vez alguien
 * añade aquí una comparación de horas para saber si un niño llegó tarde, ese
 * es exactamente el error que costó tres pantallas quitar.
 *
 * La distinción que sostiene el resto: una jornada con `configurada: false`
 * son las horas de fábrica, que nadie del colegio ha mirado. Enseñarlas igual
 * que unas horas elegidas por la dirección es afirmar una política que no
 * existe.
 */

/** Los niveles, en el orden en que se lee un colegio: de los pequeños a los grandes. */
export const NIVELES: readonly NivelEscolar[] = [
  'PREESCOLAR',
  'PRIMARIA',
  'SECUNDARIA',
  'PREPARATORIA',
  'UNIVERSIDAD',
] as const;

/** «PREESCOLAR» → «Preescolar». Misma regla que en el pase de lista. */
export function nombreDeNivel(nivel: NivelEscolar): string {
  return nivel.charAt(0) + nivel.slice(1).toLowerCase();
}

/** «06:45 – 07:15» ya en el habla del colegio: «6:45 a.m. a 7:15 a.m.». */
export function ventanaLegible(j: JornadaEscolar): string {
  return `${hhmmLegible(j.entradaDesde)} a ${hhmmLegible(j.entradaHasta)}`;
}

/**
 * Carga la jornada una vez por pantalla.
 *
 * `GET /jornada` lo puede pedir cualquier rol del plantel, TUTOR incluido, así
 * que no hace falta condicionarlo por permisos. Un fallo aquí **no** puede
 * tumbar la pantalla que lo llame: ni el pase de lista ni el portal del papá
 * sacan de aquí sus faltas ni sus retardos —esos salen del marcaje—, y lo
 * único que pierden es poder escribir a qué hora cierra la entrada. Por eso el
 * error se guarda y se enseña como aviso, no como pantalla de error.
 */
export function useJornada(tenantId: string | null) {
  const [jornada, setJornada] = React.useState<JornadaDelPlantel | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(true);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      setJornada(await jornadaEscolar.leer(tenantId));
    } catch (e) {
      setJornada(null);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const porNivel = React.useMemo(() => {
    const mapa = new Map<NivelEscolar, JornadaEscolar>();
    for (const n of jornada?.niveles ?? []) mapa.set(n.nivel, n);
    return mapa;
  }, [jornada]);

  return { jornada, porNivel, cargando, error, recargar: cargar };
}

/**
 * Cómo se le escribe a una persona el límite de los niveles que tiene delante.
 *
 * Devuelve una frase entera y no una hora suelta, y es a propósito: con un
 * nivel sale «la entrada cierra a las 8:00 a.m.», con varios que comparten
 * hora igual, y con varios que no la comparten —el caso normal del plantel
 * entero— **no se resume a una hora**, se enumeran. Dar una hora única por
 * buena para todo el colegio es exactamente el error que estas pantallas
 * vinieron a quitar, y una frase que empezara «cierra a las» seguida de cuatro
 * horas distintas lo diría mal aunque los datos fueran correctos.
 *
 * El portal del papá no la usa, y no por descuido: allí cada tarjeta es de UN
 * hijo, así que el caso de varios niveles no existe y la frase se compone con
 * el nombre del nivel delante («La entrada de Preescolar cierra a las…»), que
 * es como se lo diría la escuela a su madre.
 */
export function limiteLegible(
  porNivel: Map<NivelEscolar, JornadaEscolar>,
  niveles: readonly NivelEscolar[],
): string | null {
  const presentes = niveles.map((n) => porNivel.get(n)).filter((j): j is JornadaEscolar => !!j);
  if (presentes.length === 0) return null;

  const horas = new Set(presentes.map((j) => j.entradaHasta));
  if (horas.size === 1) return `la entrada cierra a las ${hhmmLegible(presentes[0]!.entradaHasta)}`;

  return `la entrada cierra a distinta hora en cada nivel: ${presentes
    .map((j) => `${nombreDeNivel(j.nivel)}, ${hhmmLegible(j.entradaHasta)}`)
    .join('; ')}`;
}

/**
 * ¿Comparten hora límite todos los niveles que hay delante?
 *
 * Lo pregunta el indicador de retardos: cuando la respuesta es sí cabe la hora
 * en la línea de ayuda («la entrada cierra a las 8:00 a.m.»), y cuando es no
 * la enumeración de cuatro niveles ocupa cuatro renglones y estira la tarjeta.
 * En ese caso la línea corta remite y la lista entera se dice en el detalle y
 * en el pie de la tabla, donde hay sitio.
 */
export function mismaHoraEnTodos(
  porNivel: Map<NivelEscolar, JornadaEscolar>,
  niveles: readonly NivelEscolar[],
): boolean {
  const horas = new Set(niveles.map((n) => porNivel.get(n)?.entradaHasta).filter(Boolean));
  return horas.size === 1;
}

/** Los niveles de la lista que siguen con las horas de fábrica. */
export function nivelesSinConfigurar(
  porNivel: Map<NivelEscolar, JornadaEscolar>,
  niveles: readonly NivelEscolar[],
): NivelEscolar[] {
  return niveles.filter((n) => porNivel.get(n)?.configurada === false);
}
