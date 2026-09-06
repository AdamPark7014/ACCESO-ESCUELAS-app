'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useBusquedaDiferida } from '../../../lib/busqueda-en-url';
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
  /**
   * Página del servidor, desde 1. Vive en la dirección como todo lo demás: si
   * la administradora está en la página 4 de un plantel grande y manda el
   * enlace, la directora tiene que abrir esa misma página.
   */
  pagina: number;
  /** Solo los cargos dados por pagados sin cobrar. Filtro local. */
  soloSimulados: boolean;
}

/** Campo del filtro → nombre del parámetro en la dirección. */
const CLAVES: Record<keyof Filtros, string> = {
  estado: 'estado',
  cicloId: 'ciclo',
  busqueda: 'q',
  pagina: 'pagina',
  soloSimulados: 'simulados',
};

function esEstado(v: string | null): v is EstadoCargo {
  return v !== null && (ESTADOS_CARGO as readonly string[]).includes(v);
}

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const estadoUrl = parametros.get(CLAVES.estado);
  const paginaUrl = Number(parametros.get(CLAVES.pagina));

  /* Memoizado: era un objeto literal, o sea una identidad nueva en cada
     render, y todo `useMemo` de la pantalla que lo tuviera como dependencia
     dejaba de acertar. Ver `app/alumnos/_piezas/filtros.ts`, donde esto
     costaba volver a filtrar el padron entero en cada repintado. */
  const cicloIdUrl = parametros.get(CLAVES.cicloId) ?? '';
  const busquedaUrl = parametros.get(CLAVES.busqueda) ?? '';
  const simuladosUrl = parametros.get(CLAVES.soloSimulados) === '1';
  const filtros: Filtros = React.useMemo(
    () => ({
      estado: esEstado(estadoUrl) ? estadoUrl : 'todos',
      cicloId: cicloIdUrl,
      busqueda: busquedaUrl,
      // Un `?pagina=abc` o un `?pagina=-3` escritos a mano caen en la 1 en vez
      // de pedirle al servidor un `skip` negativo.
      pagina: Number.isFinite(paginaUrl) && paginaUrl >= 1 ? Math.trunc(paginaUrl) : 1,
      soloSimulados: simuladosUrl,
    }),
    [estadoUrl, cicloIdUrl, busquedaUrl, paginaUrl, simuladosUrl],
  );

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof Filtros, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof Filtros];
        // Lo vacío se borra del enlace: una dirección con `&q=&estado=todos`
        // pegada en un chat ocupa dos líneas y no dice nada. La página 1 es lo
        // mismo: es el valor por omisión, no hace falta escribirlo.
        if (!valor || valor === 'todos' || (clave === CLAVES.pagina && valor === '1')) {
          p.delete(clave);
        } else p.set(clave, valor);
      }
      /**
       * Cambiar CUALQUIER filtro vuelve a la página 1.
       *
       * `estado` se filtra en el servidor: quien está en la página 7 de los
       * 201 y elige «vencidos» —24 cargos, una sola página— pediría la página
       * 7 de una lista de una, y el servidor contesta correctamente con una
       * lista vacía. La pantalla enseñaría «ningún cargo coincide» sobre un
       * filtro que sí tiene 24. Los locales no lo necesitan, pero acabar en la
       * página 3 después de buscar un nombre es la misma sorpresa.
       */
      if (!('pagina' in cambios)) p.delete(CLAVES.pagina);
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

  // La página NO cuenta como filtro: estar en la 3 no es haber acotado nada, y
  // ofrecer «quitar filtros» por pasar de página sería ruido.
  const hayFiltros =
    filtros.estado !== 'todos' ||
    filtros.cicloId !== '' ||
    filtros.busqueda !== '' ||
    filtros.soloSimulados;

  const fijarBusquedaEnUrl = React.useCallback((v: string) => fijar({ busqueda: v }), [fijar]);
  const [busquedaEnVivo, escribirBusqueda] = useBusquedaDiferida(filtros.busqueda, fijarBusquedaEnUrl);

  return { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros };
}
