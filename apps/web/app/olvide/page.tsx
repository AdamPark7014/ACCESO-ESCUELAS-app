import type { Metadata } from 'next';
import { PantallaOlvide } from '../../components/acceso/pantalla-olvide';

export const metadata: Metadata = { title: 'Olvidé mi contraseña' };

/** Se abre sin sesión (`lib/rutas-publicas.ts`). */
export default function OlvidePage() {
  return <PantallaOlvide />;
}
