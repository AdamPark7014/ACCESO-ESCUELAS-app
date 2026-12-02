'use client';

import * as React from 'react';
import type { Densidad } from '../tema';

/**
 * Quién está mirando la pantalla y desde dónde.
 *
 * `useDensidad()` cuando una pantalla necesita ramificar de verdad —la caseta
 * enseña una sola cifra gigante y el escritorio una tabla—, no para retocar
 * márgenes: de eso ya se encarga el tema.
 *
 * `cambiar()` la fija a mano y la recuerda. Lo usan la guía de estilo y, en su
 * momento, la pantalla de caseta, que debe quedarse en `comoda` aunque el
 * monitor sea de 24 pulgadas.
 */
interface Contexto {
  densidad: Densidad;
  cambiar: (d: Densidad) => void;
  /** true si la densidad la eligió una persona, no el tamaño de la ventana. */
  fijada: boolean;
}

const Ctx = React.createContext<Contexto>({
  densidad: 'media',
  cambiar: () => {},
  fijada: false,
});

export const useDensidad = () => React.useContext(Ctx);

const LLAVE = 'ae-densidad';
const VALIDAS: Densidad[] = ['comoda', 'media', 'tactil'];

export function ProveedorDensidad({
  children,
  inicial = 'media',
}: {
  children: React.ReactNode;
  inicial?: Densidad;
}) {
  // El primer render tiene que ser igual en el servidor y en el cliente, así
  // que arranca siempre en `inicial` y la corrección va en un efecto. Leer
  // `window.matchMedia` durante el render produce el error de hidratación de
  // React, que además solo se ve en producción.
  const [densidad, setDensidad] = React.useState<Densidad>(inicial);
  const [fijada, setFijada] = React.useState(false);

  React.useEffect(() => {
    const guardada = localStorage.getItem(LLAVE) as Densidad | null;
    if (guardada && VALIDAS.includes(guardada)) {
      setDensidad(guardada);
      setFijada(true);
      return;
    }
    // Sin elección previa: el móvil manda táctil. El papá abre esto en el
    // coche y los objetivos de 40 px no se aciertan con el pulgar.
    // También una tablet táctil (iPad en la caseta, tablet de la maestra): el
    // dedo pide 44 px aunque la pantalla sea ancha (capataz, 02-12-2026).
    if (window.matchMedia('(max-width: 599px), (pointer: coarse)').matches) setDensidad('tactil');
  }, []);

  const cambiar = React.useCallback((d: Densidad) => {
    setDensidad(d);
    setFijada(true);
    try {
      localStorage.setItem(LLAVE, d);
    } catch {
      // Modo privado o almacenamiento lleno: la densidad se pierde al
      // recargar y no pasa nada. No es motivo para romper la pantalla.
    }
  }, []);

  const valor = React.useMemo(() => ({ densidad, cambiar, fijada }), [densidad, cambiar, fijada]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
