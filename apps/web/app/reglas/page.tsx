import type { Metadata } from 'next';
import { PantallaReglas } from './pantalla';

export const metadata: Metadata = {
  title: 'Reglas de acceso',
};

/** La pantalla vive en `pantalla.tsx`; ver su cabecera y ADR-0011. */
export default function ReglasPage() {
  return <PantallaReglas />;
}
