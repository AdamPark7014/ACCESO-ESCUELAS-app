'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { esRutaSinMenu } from '../lib/rutas-publicas';
import { Chasis } from './navegacion';

/** El menú y la barra del panel, salvo en las pantallas que se abren sin sesión y en el alta de la verificación en dos pasos. */
export function ChasisSiAplica({ children }: { children: React.ReactNode }) {
  const ruta = usePathname();
  if (esRutaSinMenu(ruta)) return <>{children}</>;
  return <Chasis>{children}</Chasis>;
}
