'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { Cargando } from './cargando';

/**
 * Lo que hace una pantalla cuando la abre quien no la usa: llevarlo a su inicio.
 *
 * Antes cada pantalla enseñaba un candado con «Tu cuenta no ve…» o «Esta pantalla no es para tu rol». Adam pidió
 * que cada quien vea solo lo suyo y que nadie se tope con un «no puedes ver este módulo». El menú ya no ofrece esas
 * pantallas; aquí solo se llega con una dirección escrita a mano o un enlace viejo.
 *
 * No esconde errores: la pantalla no llegó a pedirle nada al servidor. Y no hace bucle: «/» tiene portada para
 * todos los papeles.
 */
export function IrAlInicio({ a = '/' }: { a?: string }) {
  const router = useRouter();
  React.useEffect(() => {
    router.replace(a);
  }, [a, router]);
  return <Cargando etiqueta="Abriendo tu inicio…" alto={240} />;
}
