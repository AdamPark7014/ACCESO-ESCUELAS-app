'use client';

import * as React from 'react';
import type { JornadaDelPlantel, JornadaEscolar, NivelEscolar } from '@escuela/dominio';

import { jornadaEscolar, type Rol } from '../../../lib/api';
import { correrDias, hhmmLegible } from '../../../lib/reloj';

/**
 * La jornada del plantel, del lado del navegador.
 *
 * Lo que hay aquí lo comparten las dos pantallas de este agente —el pase de
 * lista y `/asistencia/jornada`— y por eso no vive dentro de ninguna de las
 * dos. Nada de esto decide nada: la autoridad sobre la puntualidad es el motor
 * del servidor, que ya emitió su veredicto marcaje a marcaje. Esto solo sabe
 * **decir en voz alta con qué regla lo emitió**.
 *
 * La distinción que sostiene todo el archivo: una jornada con
 * `configurada: false` son las horas de fábrica, que nadie del colegio ha
 * mirado. Enseñarlas igual que unas horas elegidas por la dirección es
 * afirmar una política que no existe.
 */

/** Los cuatro, en el orden en que se lee un colegio: de los pequeños a los grandes. */
export const NIVELES: readonly NivelEscolar[] = [
  'PREESCOLAR',
  'PRIMARIA',
  'SECUNDARIA',
  'PREPARATORIA',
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
 * tumbar el pase de lista: sin jornada la pantalla sigue enseñando faltas y
 * retardos —que salen del marcaje, no de aquí— y lo único que pierde es poder
 * escribir a qué hora cierra la entrada. Por eso el error se guarda y se
 * enseña como aviso, no como pantalla de error.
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
 * buena para todo el colegio es exactamente el error que esta pantalla vino a
 * quitar, y una frase que empezara «cierra a las» seguida de cuatro horas
 * distintas lo diría mal aunque los datos fueran correctos.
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

/**
 * Los días «YYYY-MM-DD» de un rango, extremos incluidos.
 *
 * Se apoya en `correrDias` de `lib/reloj` y no en aritmética de `Date` propia,
 * que es donde este proyecto ya se quemó una vez: sumar 86.400.000 ms a una
 * fecha suelta interpretada en la zona del navegador salta o repite un día
 * cada cambio de horario.
 *
 * Vive aquí y no en `lib/reloj.ts` porque hoy lo usa una sola pantalla. En
 * cuanto lo necesite una segunda, su sitio es el reloj.
 */
export function diasDelRango(desde: string, hasta: string, tope: number): string[] {
  const dias: string[] = [];
  let dia = desde;
  while (dia <= hasta && dias.length < tope) {
    dias.push(dia);
    dia = correrDias(dia, 1);
  }
  return dias;
}

/**
 * Quién puede cambiar la jornada y reclasificar: ADMIN y DIRECTOR.
 *
 * Espejo de `@Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')` en las tres rutas de
 * escritura de `jornada.controller.ts`. Como siempre en el navegador, **no es
 * la autoridad**: el guard del servidor lo es. Esto solo evita ofrecer un
 * botón que ya sabemos que va a rebotar con 403.
 *
 * Vive aquí y no en `components/ui/permisos.ts`, que es el sitio natural y de
 * otro dueño: cuando se abra, esta función se sustituye por
 * `p.puedeConfigurarJornada` y este archivo se queda sin ella.
 */
export function puedeConfigurarJornada(rol: Rol | undefined): boolean {
  return rol === 'ADMIN' || rol === 'DIRECTOR' || rol === 'SUPER_ADMIN';
}

/**
 * Quién puede pedir las cuentas del día: los mismos menos TUTOR y RECEPCION.
 *
 * Espejo de `@Roles(...)` en `GET jornada/resumen`. Se comprueba antes de
 * llamar y no solo se atrapa el 403 después, porque un papá que abre esta
 * pantalla dejaba un «403 Forbidden» rojo en la consola del navegador cada
 * vez. La petición no aportaba nada —el fallo estaba previsto y se tragaba—
 * y el ruido hace que el siguiente 403, el que sí importe, no se distinga.
 */
export function puedeVerResumenDeJornada(rol: Rol | undefined): boolean {
  return (
    rol === 'ADMIN' ||
    rol === 'DIRECTOR' ||
    rol === 'DOCENTE' ||
    rol === 'OPERADOR' ||
    rol === 'SUPER_ADMIN'
  );
}

/**
 * Ejecuta `tarea` sobre cada elemento con como mucho `ancho` en vuelo.
 *
 * Existe por el recuento previo a reclasificar: sin simulacro en la API hay
 * que preguntar día por día, y un trimestre son 92 peticiones. Lanzarlas todas
 * de golpe satura las seis conexiones que el navegador da por origen y deja la
 * pantalla sin poder ni pintar el avance; en serie tarda tres veces más.
 * `avance` se llama tras cada una para poder decir «34 de 92».
 */
export async function enTandas<T, R>(
  elementos: readonly T[],
  ancho: number,
  tarea: (e: T) => Promise<R>,
  avance?: (hechos: number) => void,
): Promise<R[]> {
  const resultados: R[] = new Array(elementos.length);
  let siguiente = 0;
  let hechos = 0;

  async function trabajador() {
    for (;;) {
      const i = siguiente++;
      if (i >= elementos.length) return;
      resultados[i] = await tarea(elementos[i]!);
      avance?.(++hechos);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(ancho, elementos.length) }, () => trabajador()),
  );
  return resultados;
}
