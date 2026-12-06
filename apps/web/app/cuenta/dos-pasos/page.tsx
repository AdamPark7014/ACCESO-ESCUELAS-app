import type { Metadata } from 'next';
import { AltaDosPasos } from '../../../components/dos-pasos/alta-dos-pasos';

export const metadata: Metadata = { title: 'Verificación en dos pasos' };

/** Pide sesión pero se hace sin el menú del panel (`lib/rutas-publicas.ts`, `RUTAS_SIN_MENU`). */
export default function DosPasosPage() {
  return <AltaDosPasos />;
}
