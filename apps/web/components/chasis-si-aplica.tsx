'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { esRutaPublica } from '../lib/rutas-publicas';
import { Chasis } from './navegacion';

/** El menú y la barra del panel, salvo en las pantallas que se abren sin sesión. */
export function ChasisSiAplica({ children }: { children: React.ReactNode }) {
  const ruta = usePathname();
  if (esRutaPublica(ruta)) return <>{children}</>;
  return <Chasis>{children}</Chasis>;
}
