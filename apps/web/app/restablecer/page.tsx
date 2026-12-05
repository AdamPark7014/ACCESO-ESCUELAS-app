import type { Metadata } from 'next';
import { PantallaEnlace } from '../../components/acceso/pantalla-enlace';

export const metadata: Metadata = { title: 'Restablece tu contraseña' };

/** El correo de recuperación apunta aquí con `#token=…`. Se abre sin sesión (`lib/rutas-publicas.ts`). */
export default function RestablecerPage() {
  return <PantallaEnlace tipo="RECUPERACION" />;
}
