import type { Metadata } from 'next';
import { PantallaOnboarding } from './pantalla';

export const metadata: Metadata = {
  title: 'Puesta en marcha',
};

/**
 * El envoltorio es todo lo que hay aquí; la pantalla entera está en
 * `pantalla.tsx` y la medición de cada paso, que es pura, en
 * `_piezas/alta.ts`.
 */
export default function OnboardingPage() {
  return <PantallaOnboarding />;
}
