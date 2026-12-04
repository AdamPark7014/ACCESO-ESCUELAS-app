'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useBusquedaDiferida } from '../../../lib/busqueda-en-url';
import type { CriteriosCenso, FiltroFalta } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   LOS FILTROS VIVEN EN LA DIRECCIÓN

   Misma razón que en Alumnos y en Cobranza: «hay 231 tutores sin cuenta» solo
   sirve si se puede mandar a alguien la lista exacta. Con el filtro en
   `useState` lo único que se puede mandar es una instrucción, y quien la
   recibe acaba mirando otra cosa.

   `familia` es el parámetro de la ficha abierta: así el enlace a una familia
   concreta también se puede pegar en un chat, y el botón de atrás cierra la
   ficha en vez de sacar de la pantalla.
   ══════════════════════════════════════════════════════════════════════════ */

const CLAVES: Record<keyof CriteriosCenso, string> = {
  busqueda: 'q',
  falta: 'falta',
};

const CLAVE_FICHA = 'familia';

/* ── Añadido por W2-FAMILIA ──────────────────────────────────────────────
   La página y la vista también son estado de la pantalla, así que también
   viven en la dirección. «Mándame la página 4 de los adultos sin cuenta» tiene
   que ser un enlace, igual que el filtro.

   `pagina` es 1 para la persona y 0 para el DataGrid. La conversión se hace en
   un solo sitio —aquí— porque tenerla repartida es cómo salen los paginadores
   que se saltan una fila entre página y página. */
const CLAVE_PAGINA = 'p';
const CLAVE_POR_PAGINA = 'n';
const CLAVE_VISTA = 'vista';

export type VistaDelCenso = 'familias' | 'adultos';

const VISTAS: readonly VistaDelCenso[] = ['familias', 'adultos'];
const TAMANOS: readonly number[] = [10, 25, 50, 100];

const FALTAS: readonly FiltroFalta[] = [
  'todas',
  'sin-portal',
  'sin-tutores',
  'sin-hijos',
  'hijos-sin-tutor',
];

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const faltaUrl = parametros.get(CLAVES.falta);
  /* Memoizado: era un objeto literal, o sea una identidad nueva en cada
     render, y todo `useMemo` de la pantalla que lo tuviera como dependencia
     dejaba de acertar. Ver `app/alumnos/_piezas/filtros.ts`, donde esto
     costaba volver a filtrar el padron entero en cada repintado. */
  const busquedaUrl = parametros.get(CLAVES.busqueda) ?? '';
  const criterios: CriteriosCenso = React.useMemo(
    () => ({
      busqueda: busquedaUrl,
      falta:
        faltaUrl !== null && (FALTAS as readonly string[]).includes(faltaUrl)
          ? (faltaUrl as FiltroFalta)
          : 'todas',
    }),
    [busquedaUrl, faltaUrl],
  );

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof CriteriosCenso, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof CriteriosCenso];
        if (!valor || valor === 'todas') p.delete(clave);
        else p.set(clave, valor);
      }
      /* Cambiar un filtro devuelve a la primera página. Sin esto, buscar
         «gomez» estando en la página 4 de 6 deja la tabla vacía sobre un
         resultado de dos filas, y parece que la búsqueda no encontró nada. */
      p.delete(CLAVE_PAGINA);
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

  const hayFiltros = criterios.busqueda !== '' || criterios.falta !== 'todas';

  /* ── Página y vista ──────────────────────────────────────────────────── */

  const porPaginaUrl = Number(parametros.get(CLAVE_POR_PAGINA));
  const porPagina = TAMANOS.includes(porPaginaUrl) ? porPaginaUrl : 25;
  const paginaUrl = Number(parametros.get(CLAVE_PAGINA));
  const pagina = Number.isInteger(paginaUrl) && paginaUrl >= 1 ? paginaUrl : 1;

  const vistaUrl = parametros.get(CLAVE_VISTA);
  const vista: VistaDelCenso =
    vistaUrl !== null && (VISTAS as readonly string[]).includes(vistaUrl)
      ? (vistaUrl as VistaDelCenso)
      : 'familias';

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

  const fijarVista = React.useCallback(
    (v: VistaDelCenso) => {
      const p = new URLSearchParams(cadena);
      if (v === 'familias') p.delete(CLAVE_VISTA);
      else p.set(CLAVE_VISTA, v);
      // Cambiar de vista cambia lo que cuenta una fila: la página 3 de familias
      // no es la página 3 de adultos.
      p.delete(CLAVE_PAGINA);
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  /**
   * Filtro y vista en UN solo cambio de dirección. Llamar a `fijar` y luego a `fijarVista` no sirve: las dos parten de
   * la misma cadena y la segunda borra lo que puso la primera (el botón «Ver la lista» del aviso llegaba a «Por
   * adulto» pero sin el filtro «sin acceso al portal»).
   */
  const fijarFiltroYVista = React.useCallback(
    (falta: string, v: VistaDelCenso) => {
      const p = new URLSearchParams(cadena);
      if (!falta || falta === 'todas') p.delete(CLAVES.falta);
      else p.set(CLAVES.falta, falta);
      if (v === 'familias') p.delete(CLAVE_VISTA);
      else p.set(CLAVE_VISTA, v);
      p.delete(CLAVE_PAGINA);
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  /* ── La ficha abierta ────────────────────────────────────────────────── */

  const fichaId = parametros.get(CLAVE_FICHA);

  const abrirFicha = React.useCallback(
    (id: string) => {
      const p = new URLSearchParams(cadena);
      p.set(CLAVE_FICHA, id);
      router.replace(`${ruta}?${p}`, { scroll: false });
    },
    [cadena, ruta, router],
  );

  const cerrarFicha = React.useCallback(() => {
    const p = new URLSearchParams(cadena);
    p.delete(CLAVE_FICHA);
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  const fijarBusquedaEnUrl = React.useCallback((v: string) => fijar({ busqueda: v }), [fijar]);
  const [busquedaEnVivo, escribirBusqueda] = useBusquedaDiferida(criterios.busqueda, fijarBusquedaEnUrl);

  return {
    criterios,
    busquedaEnVivo,
    escribirBusqueda,
    fijar,
    limpiar,
    hayFiltros,
    fichaId,
    abrirFicha,
    cerrarFicha,
    pagina,
    porPagina,
    fijarPagina,
    vista,
    fijarVista,
    fijarFiltroYVista,
  };
}
