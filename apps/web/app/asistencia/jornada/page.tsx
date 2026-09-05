import type { Metadata } from 'next';
import { PantallaJornada } from './pantalla';

export const metadata: Metadata = {
  title: 'Jornada escolar',
};

/**
 * Ruta hija de Asistencia. El porqué de que viva aquí y no en `/jornada` está
 * argumentado en la cabecera de `pantalla.tsx`, que es donde se puede leer
 * junto al código que lo aplica.
 *
 * A diferencia del pase de lista, esta pantalla no lee la dirección: no hay
 * `useSearchParams()` y por tanto no hace falta el límite de suspense.
 */
export default function JornadaPage() {
  return <PantallaJornada />;
}
