'use client';

import type { Rol } from '../../../lib/api';
import { correrDias } from '../../../lib/reloj';

/**
 * Lo que solo hace falta para CAMBIAR la jornada.
 *
 * Leerla y decirla en voz alta se mudó a `lib/jornada.ts` cuando apareció la
 * tercera pantalla que lo necesitaba —el portal del papá—, que no es de
 * asistencia y que además abre otro rol. Aquí se quedó lo que de verdad es de
 * estas dos pantallas: quién puede escribir, cómo se recorre un rango de días
 * y cómo se lanzan las peticiones del recuento previo a reclasificar.
 *
 * Si buscas `useJornada`, `nombreDeNivel`, `ventanaLegible`, `limiteLegible`,
 * `mismaHoraEnTodos`, `nivelesSinConfigurar` o `NIVELES`, están en
 * `lib/jornada.ts` y siguen haciendo exactamente lo mismo.
 */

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
