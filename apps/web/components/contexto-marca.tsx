'use client';

import * as React from 'react';
import type { MarcaColegio } from './tema';

/**
 * Dónde vive la marca del colegio mientras la aplicación está abierta.
 *
 * ── Por qué hace falta un contexto y no bastaba una prop ──
 *
 * El tema de MUI se construye en `Proveedores`, que envuelve a `SesionGuard`.
 * Pero **quién es el colegio no se sabe hasta que hay sesión**, y la sesión la
 * resuelve el guard, que está por dentro. El dato lo necesita el de fuera y lo
 * descubre el de dentro.
 *
 * Este módulo rompe ese nudo sin mover a nadie de sitio: el estado se declara
 * arriba y se rellena desde abajo. `Proveedores` guarda el valor y construye
 * el tema con él; `SincronizarMarcaDelColegio`, ya dentro del guard, lo
 * publica en cuanto sabe a qué plantel pertenece el usuario.
 *
 * Vive en su propio archivo, y no dentro de `proveedores.tsx`, para que
 * `marca.tsx` pueda leerlo sin cerrar un ciclo de importaciones
 * (`proveedores` → `sesion-guard` → `marca` → `proveedores`).
 */

export interface ValorMarca {
  /** `undefined` hasta que se resuelve. El tema usa el azul base mientras. */
  marca?: MarcaColegio;
  aplicar: (marca: MarcaColegio) => void;
}

const Ctx = React.createContext<ValorMarca>({ aplicar: () => {} });

export const ProveedorMarcaColegio = Ctx.Provider;

/** `const { marca } = useMarcaColegio()` en cualquier parte del chasis. */
export const useMarcaColegio = () => React.useContext(Ctx);
