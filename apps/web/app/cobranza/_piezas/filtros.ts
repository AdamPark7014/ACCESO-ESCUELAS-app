'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ESTADOS_CARGO, type EstadoCargo } from '@escuela/dominio';

/* ══════════════════════════════════════════════════════════════════════════
   LOS FILTROS VIVEN EN LA DIRECCIÓN

   El caso concreto: la administradora ve que quedan diecinueve pendientes del
   ciclo 2026-2027 y quiere que la directora mire esa misma lista. Con el
   estado en `useState` lo único que puede mandar es «entra en Cobranza y
   filtra tú», y la otra persona acaba mirando otra cosa. Con el filtro en la
   dirección, el enlace lleva a la misma vista, se guarda en marcadores y el
   botón de atrás deshace el filtro —que es lo que todo el mundo intenta—.

   Aquí NO se toca `pago` ni `cargo`: son los parámetros con los que vuelve la
   pasarela y los administra `retorno-pago.ts`. Como `fijar()` reconstruye la
   consulta a partir de la que hay, sobreviven a cualquier cambio de filtro y
   solo desaparecen cuando el usuario cierra el aviso de vuelta.
   ══════════════════════════════════════════════════════════════════════════ */

/** `'todos'` no es un estado del dominio; es la ausencia de filtro. */
export type FiltroEstado = 'todos' | EstadoCargo;

export interface Filtros {
  estado: FiltroEstado;
  /** Id del ciclo, o cadena vacía para todos. */
  cicloId: string;
  /** Texto libre: nombre del alumno o de la familia. */
  busqueda: string;
}

/** Campo del filtro → nombre del parámetro en la dirección. */
const CLAVES: Record<keyof Filtros, string> = {
  estado: 'estado',
  cicloId: 'ciclo',
  busqueda: 'q',
};

function esEstado(v: string | null): v is EstadoCargo {
  return v !== null && (ESTADOS_CARGO as readonly string[]).includes(v);
}

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const estadoUrl = parametros.get(CLAVES.estado);

  const filtros: Filtros = {
    estado: esEstado(estadoUrl) ? estadoUrl : 'todos',
    cicloId: parametros.get(CLAVES.cicloId) ?? '',
    busqueda: parametros.get(CLAVES.busqueda) ?? '',
  };

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof Filtros, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof Filtros];
        // Lo vacío se borra del enlace: una dirección con `&q=&estado=todos`
        // pegada en un chat ocupa dos líneas y no dice nada.
        if (!valor || valor === 'todos') p.delete(clave);
        else p.set(clave, valor);
      }
      // `replace` y no `push`: teclear en el buscador no debe dejar una
      // entrada de historial por letra.
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  const limpiar = React.useCallback(() => {
    // Se conservan `pago` y `cargo` si están: quitar filtros no debería
    // borrar el aviso de «tu pago se registró».
    const p = new URLSearchParams(cadena);
    for (const clave of Object.values(CLAVES)) p.delete(clave);
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  const hayFiltros =
    filtros.estado !== 'todos' || filtros.cicloId !== '' || filtros.busqueda !== '';

  return { filtros, fijar, limpiar, hayFiltros };
}
