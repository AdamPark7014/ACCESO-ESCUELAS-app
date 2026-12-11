'use client';

import * as React from 'react';
import { normalizarError } from '../../../lib/api';

/**
 * Una consulta de la portada con sus cuatro estados dichos en voz alta.
 *
 * `null` y `[]` no bastan: «todavía no llega», «llegó vacío», «falló» y «no te
 * toca verlo» son cuatro cosas distintas y se pintan distinto. Una portada que
 * las confunde dice «Estás al día» mientras cobranza no ha contestado.
 *
 * - `cargando`: el hueco ya mide lo que medirá el contenido (esqueleto).
 * - `error`: se enseña con «Reintentar»; no tumba el resto de la portada.
 * - `sin-permiso`: un 403. La entrada se esconde; nunca se pinta una tarjeta de
 *   «no tienes permiso» a un papá que no pidió nada raro.
 * - `listo`: con sus datos, vacíos o no.
 */
export type Carga<T> =
  | { estado: 'cargando' }
  | { estado: 'error'; error: unknown }
  | { estado: 'sin-permiso' }
  | { estado: 'listo'; datos: T };

export const CARGANDO: Carga<never> = { estado: 'cargando' };

/** Convierte lo que atrapó un `catch` en el estado que corresponde. */
export function cargaDeError(error: unknown): Carga<never> {
  return normalizarError(error).causa === 'permiso'
    ? { estado: 'sin-permiso' }
    : { estado: 'error', error };
}

/**
 * Pide `cargador` cuando cambia `clave` y devuelve su estado más `recargar`.
 * Un `cargador` `null` deja la fuente en `cargando` sin pedir nada (todavía no
 * hay sesión o no hay expediente).
 */
export function useFuente<T>(
  cargador: (() => Promise<T>) | null,
  clave: string,
): { carga: Carga<T>; recargar: () => void; refrescar: () => Promise<void> } {
  const [carga, setCarga] = React.useState<Carga<T>>(CARGANDO);
  // El cargador se lee por referencia: cambia de identidad en cada render y no
  // debe volver a pedir los datos cada vez que la portada se repinta.
  const origen = React.useRef(cargador);
  origen.current = cargador;
  const ronda = React.useRef(0);

  const pedir = React.useCallback(async () => {
    const fn = origen.current;
    if (!fn) return;
    const mia = ++ronda.current;
    try {
      const datos = await fn();
      if (mia === ronda.current) setCarga({ estado: 'listo', datos });
    } catch (e) {
      if (mia === ronda.current) setCarga(cargaDeError(e));
    }
  }, []);

  React.useEffect(() => {
    setCarga(CARGANDO);
    void pedir();
    return () => {
      // Una respuesta que llega después de cambiar de clave o de salir no pinta nada.
      ronda.current += 1;
    };
    // `clave` es lo que decide cuándo se vuelve a pedir; `pedir` es estable.
  }, [clave, pedir]);

  const recargar = React.useCallback(() => {
    setCarga(CARGANDO);
    void pedir();
  }, [pedir]);

  /**
   * Vuelve a pedir SIN tirar lo que ya se enseña: para después de firmar un
   * permiso, donde volver al esqueleto haría parpadear la lista entera.
   */
  const refrescar = React.useCallback(() => pedir(), [pedir]);

  return { carga, recargar, refrescar };
}
