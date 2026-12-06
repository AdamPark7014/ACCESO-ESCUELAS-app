'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useBusquedaDiferida } from '../../../lib/busqueda-en-url';
import { fechaEscolarDeHoy } from '../../../lib/reloj';

/**
 * Los filtros viven en la URL, no en `useState`.
 *
 * El motivo es concreto: un director que ve que en 3o Primaria B faltaron
 * nueve alumnos el 27 de agosto quiere mandarle ESA pantalla a la
 * coordinadora del turno. Con el estado en memoria lo único que puede mandar
 * es «entra en Asistencia y busca», y la mitad de las veces la otra persona
 * mira otro día. Con la fecha y el grupo en la dirección, el enlace lleva a
 * la misma vista, se puede guardar en marcadores y el botón de atrás del
 * navegador deshace el filtro —que es lo que todo el mundo intenta.
 *
 * La fecha se escribe en la dirección aunque sea la de hoy. Un enlace sin
 * fecha significa «hoy» para quien lo abra, que puede ser mañana: es la
 * diferencia entre compartir un día y compartir un despiste.
 *
 * ── El filtro que se fue (W1-JORNADA) ──
 *
 * Aquí vivía `limite`, la hora límite del retardo, editable y con su parámetro
 * `?limite=` en la dirección. Se ha ido con el cálculo que la usaba: el
 * veredicto lo emite el motor contra la jornada del **nivel** del alumno, y
 * una sola hora en la barra de filtros no podía ser a la vez la de secundaria
 * y la de preescolar. Cambiarla ahora no cambiaría ningún número, que es la
 * peor clase de control: uno que finge mandar.
 *
 * La hora se cambia donde tiene consecuencias, en `/asistencia/jornada`. Un
 * enlace viejo con `?limite=07:30` sigue abriendo la pantalla sin romperse:
 * el parámetro sobra y se ignora.
 */

export type FiltroEstado =
  | 'todos'
  | 'presentes'
  | 'faltas'
  | 'retardos'
  | 'sin-clasificar'
  | 'sin-salida';

export const ESTADOS: Array<{ valor: FiltroEstado; etiqueta: string }> = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'faltas', etiqueta: 'Solo sin registro' },
  { valor: 'retardos', etiqueta: 'Solo entraron tarde' },
  { valor: 'presentes', etiqueta: 'Solo con entrada' },
  { valor: 'sin-clasificar', etiqueta: 'Sin clasificar' },
  { valor: 'sin-salida', etiqueta: 'Sin salida registrada' },
];

export interface Filtros {
  /** «YYYY-MM-DD», día del calendario del colegio. */
  fecha: string;
  /** Id del grupo, o cadena vacía para todo el plantel. */
  grupoId: string;
  estado: FiltroEstado;
  /** Búsqueda por nombre de alumno. */
  busqueda: string;
}

/** Campo del filtro → nombre del parámetro en la dirección. */
const CLAVES: Record<keyof Filtros, string> = {
  fecha: 'fecha',
  grupoId: 'grupo',
  estado: 'estado',
  busqueda: 'q',
};

function esEstado(v: string | null): v is FiltroEstado {
  return ESTADOS.some((e) => e.valor === v);
}

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const fechaUrl = parametros.get(CLAVES.fecha);
  const estadoUrl = parametros.get(CLAVES.estado);

  /* Memoizado: era un objeto literal, o sea una identidad nueva en cada
     render, y todo `useMemo` de la pantalla que lo tuviera como dependencia
     dejaba de acertar. Ver `app/alumnos/_piezas/filtros.ts`, donde esto
     costaba volver a filtrar el padron entero en cada repintado. */
  const grupoIdUrl = parametros.get(CLAVES.grupoId) ?? '';
  const busquedaUrl = parametros.get(CLAVES.busqueda) ?? '';
  const filtros: Filtros = React.useMemo(
    () => ({
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(fechaUrl ?? '') ? fechaUrl! : fechaEscolarDeHoy(),
      grupoId: grupoIdUrl,
      estado: esEstado(estadoUrl) ? estadoUrl : 'todos',
      busqueda: busquedaUrl,
    }),
    [fechaUrl, grupoIdUrl, estadoUrl, busquedaUrl],
  );

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof Filtros, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof Filtros];
        // Vacío se borra del enlace: una dirección con `&q=&estado=todos`
        // pegada en un chat no dice nada y ocupa dos líneas.
        if (!valor) p.delete(clave);
        else p.set(clave, valor);
      }
      // La fecha se conserva siempre explícita, incluso al limpiar el resto.
      if (!p.get(CLAVES.fecha)) p.set(CLAVES.fecha, filtros.fecha);
      router.replace(`${ruta}?${p.toString()}`, { scroll: false });
    },
    [cadena, ruta, router, filtros.fecha],
  );

  const limpiar = React.useCallback(() => {
    router.replace(`${ruta}?${CLAVES.fecha}=${filtros.fecha}`, { scroll: false });
  }, [ruta, router, filtros.fecha]);

  // Al entrar sin fecha, se fija la de hoy en la dirección. Así cualquier
  // enlace copiado de la barra ya lleva el día, aunque el usuario no haya
  // tocado el selector.
  React.useEffect(() => {
    if (!fechaUrl) {
      const p = new URLSearchParams(cadena);
      p.set(CLAVES.fecha, fechaEscolarDeHoy());
      router.replace(`${ruta}?${p.toString()}`, { scroll: false });
    }
  }, [fechaUrl, cadena, ruta, router]);

  const hayFiltros =
    filtros.grupoId !== '' || filtros.estado !== 'todos' || filtros.busqueda !== '';

  const fijarBusquedaEnUrl = React.useCallback((v: string) => fijar({ busqueda: v }), [fijar]);
  const [busquedaEnVivo, escribirBusqueda] = useBusquedaDiferida(filtros.busqueda, fijarBusquedaEnUrl);

  return { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros };
}
