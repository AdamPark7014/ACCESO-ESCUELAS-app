'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { NIVELES_ESCOLARES, type NivelEscolar } from '@escuela/dominio';
import type { CriteriosPadron, FiltroPendiente, FiltroSituacion } from './padron';

/* ══════════════════════════════════════════════════════════════════════════
   LOS FILTROS VIVEN EN LA DIRECCIÓN

   El caso real: la directora ve que hay treinta alumnos activos sin
   autorización del rostro y quiere que la secretaria trabaje esa lista. Con
   el filtro en `useState` lo único que puede mandarle es «entra en Alumnos y
   filtra tú», y acaban mirando dos listas distintas. Con el filtro en la
   dirección, el enlace lleva a la misma vista, se guarda en marcadores y el
   botón de atrás deshace el filtro —que es lo que todo el mundo intenta—.

   `nuevo` no se toca aquí: es el parámetro con el que Familias abre esta
   pantalla ya con una familia elegida en el alta. Como `fijar()` reconstruye
   la consulta a partir de la que hay, sobrevive a cualquier cambio de filtro
   y solo desaparece cuando se cierra el formulario.
   ══════════════════════════════════════════════════════════════════════════ */

/** Campo del filtro → nombre del parámetro en la dirección. */
const CLAVES: Record<keyof CriteriosPadron, string> = {
  busqueda: 'q',
  grupoId: 'grupo',
  nivel: 'nivel',
  situacion: 'situacion',
  pendiente: 'falta',
};

/** El parámetro con el que Familias pide el alta de un alumno suyo. */
export const CLAVE_ALTA = 'nuevo';

/* ── Añadido por W2-FAMILIA ──────────────────────────────────────────────
   La página también es estado de la pantalla. «Mira la página 3 del padrón de
   secundaria» tiene que ser un enlace, no una instrucción. */
const CLAVE_PAGINA = 'p';
const CLAVE_POR_PAGINA = 'n';
const TAMANOS: readonly number[] = [10, 25, 50, 100];

const SITUACIONES: readonly FiltroSituacion[] = ['todos', 'activos', 'bajas'];
const PENDIENTES: readonly FiltroPendiente[] = [
  'todos',
  'sin-tutor',
  'sin-autorizacion',
  'sin-grupo',
];

function unaDe<T extends string>(valores: readonly T[], v: string | null, porOmision: T): T {
  return v !== null && (valores as readonly string[]).includes(v) ? (v as T) : porOmision;
}

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const nivelUrl = parametros.get(CLAVES.nivel);
  const criterios: CriteriosPadron = {
    busqueda: parametros.get(CLAVES.busqueda) ?? '',
    grupoId: parametros.get(CLAVES.grupoId) ?? '',
    nivel:
      nivelUrl !== null && (NIVELES_ESCOLARES as readonly string[]).includes(nivelUrl)
        ? (nivelUrl as NivelEscolar)
        : '',
    // Por omisión se enseñan solo los activos: el padrón de trabajo del
    // colegio son los que vienen mañana, no los ocho que se dieron de baja.
    situacion: unaDe(SITUACIONES, parametros.get(CLAVES.situacion), 'activos'),
    pendiente: unaDe(PENDIENTES, parametros.get(CLAVES.pendiente), 'todos'),
  };

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof CriteriosPadron, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof CriteriosPadron];
        // Lo vacío se borra: una dirección con `&q=&nivel=` pegada en un chat
        // ocupa dos líneas y no dice nada. `situacion=activos` es la omisión,
        // así que tampoco se escribe.
        if (!valor || valor === 'todos' || (campo === 'situacion' && valor === 'activos')) {
          p.delete(clave);
        } else {
          p.set(clave, valor);
        }
      }
      /* Cambiar un filtro devuelve a la primera página. Sin esto, elegir «3o
         Primaria B» estando en la página 6 deja la tabla vacía sobre un
         resultado de veinte filas, y parece que el grupo no tiene a nadie. */
      p.delete(CLAVE_PAGINA);
      // `replace` y no `push`: teclear en el buscador no debe dejar una
      // entrada de historial por letra.
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  const limpiar = React.useCallback(() => {
    const p = new URLSearchParams(cadena);
    for (const clave of Object.values(CLAVES)) p.delete(clave);
    p.delete(CLAVE_PAGINA);
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  const hayFiltros =
    criterios.busqueda !== '' ||
    criterios.grupoId !== '' ||
    criterios.nivel !== '' ||
    criterios.situacion !== 'activos' ||
    criterios.pendiente !== 'todos';

  /* ── El alta que llega desde Familias ────────────────────────────────── */

  const familiaDelAlta = parametros.get(CLAVE_ALTA);

  const cerrarAlta = React.useCallback(() => {
    const p = new URLSearchParams(cadena);
    p.delete(CLAVE_ALTA);
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  /* ── La página ───────────────────────────────────────────────────────── */

  const porPaginaUrl = Number(parametros.get(CLAVE_POR_PAGINA));
  const porPagina = TAMANOS.includes(porPaginaUrl) ? porPaginaUrl : 25;
  const paginaUrl = Number(parametros.get(CLAVE_PAGINA));
  const pagina = Number.isInteger(paginaUrl) && paginaUrl >= 1 ? paginaUrl : 1;

  const fijarPagina = React.useCallback(
    (nueva: number, tamano: number) => {
      const p = new URLSearchParams(cadena);
      if (nueva <= 1) p.delete(CLAVE_PAGINA);
      else p.set(CLAVE_PAGINA, String(nueva));
      if (tamano === 25) p.delete(CLAVE_POR_PAGINA);
      else p.set(CLAVE_POR_PAGINA, String(tamano));
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  return {
    criterios,
    fijar,
    limpiar,
    hayFiltros,
    familiaDelAlta,
    cerrarAlta,
    pagina,
    porPagina,
    fijarPagina,
  };
}
