'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useBusquedaDiferida } from '../../../lib/busqueda-en-url';
import type { NivelEscolar } from '@escuela/dominio';
import type { FilaAlumno } from './padron';

/**
 * Los filtros de la pantalla viven en la dirección, no en `useState`.
 *
 * El motivo es el mismo que en Asistencia y merece repetirse: quien ve que
 * quedan treinta alumnos sin autorización del tutor quiere mandarle ESA vista
 * a la coordinadora. Con el estado en memoria lo único que puede mandar es
 * «entra en Acceso y filtra». Además el botón de atrás deshace el filtro, que
 * es lo que todo el mundo intenta.
 *
 * A diferencia de Asistencia, aquí no hay fecha: el padrón no es de un día.
 * Una dirección sin parámetros significa «alumnos activos, todos los grupos»,
 * que es lo mismo hoy y dentro de un mes.
 */

export type VistaAlumnos =
  | 'activos'
  | 'sin-autorizacion'
  | 'pendientes'
  | 'al-dia'
  | 'bajas'
  | 'todos';

export const VISTAS: Array<{ valor: VistaAlumnos; etiqueta: string }> = [
  { valor: 'activos', etiqueta: 'Alumnos activos' },
  { valor: 'sin-autorizacion', etiqueta: 'Falta autorización del tutor' },
  { valor: 'pendientes', etiqueta: 'Rostro pendiente de este ciclo' },
  { valor: 'al-dia', etiqueta: 'Rostro al día' },
  { valor: 'bajas', etiqueta: 'Dados de baja' },
  { valor: 'todos', etiqueta: 'Todos, bajas incluidas' },
];

export const NIVELES_FILTRO: Array<{ valor: NivelEscolar; etiqueta: string }> = [
  { valor: 'PREESCOLAR', etiqueta: 'Preescolar' },
  { valor: 'PRIMARIA', etiqueta: 'Primaria' },
  { valor: 'SECUNDARIA', etiqueta: 'Secundaria' },
  { valor: 'PREPARATORIA', etiqueta: 'Preparatoria' },
  { valor: 'UNIVERSIDAD', etiqueta: 'Universidad' },
];

export interface Filtros {
  /** Búsqueda por nombre del alumno. */
  busqueda: string;
  /** Id del grupo, o cadena vacía para todo el plantel. */
  grupoId: string;
  /** Nivel escolar, o cadena vacía para todos. */
  nivel: NivelEscolar | '';
  vista: VistaAlumnos;
}

const CLAVES: Record<keyof Filtros, string> = {
  busqueda: 'q',
  grupoId: 'grupo',
  nivel: 'nivel',
  vista: 'ver',
};

function esVista(v: string | null): v is VistaAlumnos {
  return VISTAS.some((x) => x.valor === v);
}

function esNivel(v: string | null): v is NivelEscolar {
  return NIVELES_FILTRO.some((x) => x.valor === v);
}

export function useFiltros() {
  const parametros = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();

  const vistaUrl = parametros.get(CLAVES.vista);
  const nivelUrl = parametros.get(CLAVES.nivel);

  /* Memoizado: era un objeto literal, o sea una identidad nueva en cada
     render, y todo `useMemo` de la pantalla que lo tuviera como dependencia
     dejaba de acertar. Ver `app/alumnos/_piezas/filtros.ts`, donde esto
     costaba volver a filtrar el padron entero en cada repintado. */
  const busquedaUrl = parametros.get(CLAVES.busqueda) ?? '';
  const grupoIdUrl = parametros.get(CLAVES.grupoId) ?? '';
  const filtros: Filtros = React.useMemo(
    () => ({
      busqueda: busquedaUrl,
      grupoId: grupoIdUrl,
      nivel: esNivel(nivelUrl) ? nivelUrl : '',
      vista: esVista(vistaUrl) ? vistaUrl : 'activos',
    }),
    [busquedaUrl, grupoIdUrl, nivelUrl, vistaUrl],
  );

  const cadena = parametros.toString();

  const fijar = React.useCallback(
    (cambios: Partial<Record<keyof Filtros, string>>) => {
      const p = new URLSearchParams(cadena);
      for (const [campo, valor] of Object.entries(cambios)) {
        const clave = CLAVES[campo as keyof Filtros];
        // Lo vacío se borra del enlace: una dirección con `&q=&ver=activos`
        // pegada en un chat ocupa dos líneas y no dice nada.
        if (!valor || (campo === 'vista' && valor === 'activos')) p.delete(clave);
        else p.set(clave, valor);
      }
      const cola = p.toString();
      router.replace(cola ? `${ruta}?${cola}` : ruta, { scroll: false });
    },
    [cadena, ruta, router],
  );

  const limpiar = React.useCallback(() => {
    router.replace(ruta, { scroll: false });
  }, [ruta, router]);

  const hayFiltros =
    filtros.busqueda !== '' ||
    filtros.grupoId !== '' ||
    filtros.nivel !== '' ||
    filtros.vista !== 'activos';

  const fijarBusquedaEnUrl = React.useCallback((v: string) => fijar({ busqueda: v }), [fijar]);
  const [busquedaEnVivo, escribirBusqueda] = useBusquedaDiferida(filtros.busqueda, fijarBusquedaEnUrl);

  return { filtros, busquedaEnVivo, escribirBusqueda, fijar, limpiar, hayFiltros };
}

/**
 * Normaliza para buscar: sin acentos y en minúsculas.
 *
 * Sin esto, escribir «ramirez» no encuentra a «Ramírez», que es exactamente lo
 * que teclea quien busca deprisa en la ventanilla.
 */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Aplica los filtros. Puro: la pantalla solo lo memoriza. */
export function filtrar(filas: FilaAlumno[], filtros: Filtros): FilaAlumno[] {
  const aguja = normalizar(filtros.busqueda);
  return filas.filter((f) => {
    if (filtros.grupoId && f.grupoId !== filtros.grupoId) return false;
    if (filtros.nivel && f.nivel !== filtros.nivel) return false;
    if (aguja && !normalizar(f.nombre).includes(aguja)) return false;

    switch (filtros.vista) {
      case 'todos':
        return true;
      case 'bajas':
        return !f.activo;
      case 'sin-autorizacion':
        return f.activo && f.estado === 'SIN_AUTORIZACION';
      case 'pendientes':
        return f.activo && f.estado === 'PENDIENTE';
      case 'al-dia':
        return f.activo && f.estado === 'AL_DIA';
      case 'activos':
      default:
        return f.activo;
    }
  });
}
