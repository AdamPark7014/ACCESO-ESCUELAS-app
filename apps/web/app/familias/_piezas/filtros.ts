'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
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
  const criterios: CriteriosCenso = {
    busqueda: parametros.get(CLAVES.busqueda) ?? '',
    falta:
      faltaUrl !== null && (FALTAS as readonly string[]).includes(faltaUrl)
        ? (faltaUrl as FiltroFalta)
        : 'todas',
  };

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof CriteriosCenso, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof CriteriosCenso];
        if (!valor || valor === 'todas') p.delete(clave);
        else p.set(clave, valor);
      }
      router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  const limpiar = React.useCallback(() => {
    const p = new URLSearchParams(cadena);
    for (const clave of Object.values(CLAVES)) p.delete(clave);
    router.replace(p.toString() ? `${ruta}?${p}` : ruta, { scroll: false });
  }, [cadena, ruta, router]);

  const hayFiltros = criterios.busqueda !== '' || criterios.falta !== 'todas';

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

  return { criterios, fijar, limpiar, hayFiltros, fichaId, abrirFicha, cerrarFicha };
}
