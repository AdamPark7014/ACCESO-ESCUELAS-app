import type { Metadata } from 'next';
import { PantallaVerificar } from '../../components/dos-pasos/pantalla-verificar';

export const metadata: Metadata = { title: 'Verificación en dos pasos' };

/** Se abre sin sesión (`lib/rutas-publicas.ts`): la contraseña ya estaba bien, falta el segundo paso. */
export default function VerificarPage() {
  return <PantallaVerificar />;
}
