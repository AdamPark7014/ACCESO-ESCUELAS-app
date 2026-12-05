import type { Metadata } from 'next';
import { PantallaEnlace } from '../../components/acceso/pantalla-enlace';

export const metadata: Metadata = { title: 'Elige tu contraseña' };

/** El correo de invitación apunta aquí con `#token=…`. Se abre sin sesión (`lib/rutas-publicas.ts`). */
export default function BienvenidaPage() {
  return <PantallaEnlace tipo="INVITACION" />;
}
