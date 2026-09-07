import type { Metadata } from 'next';
import { PantallaExpediente } from './pantalla';

export const metadata: Metadata = {
  title: 'Expediente',
};

/**
 * La primera ruta con dirección propia del producto.
 *
 * Hasta hoy no había ninguna: veinticinco pantallas y cero rutas dinámicas,
 * así que nada de lo que enseña este sistema se podía enlazar, compartir ni
 * pegar en un correo. «Mira el expediente de Ana» se decía por teléfono
 * explicando qué filtros poner.
 *
 * El nombre del alumno NO va en el título del documento a propósito: el
 * título acaba en el historial del navegador, en la barra de tareas y en los
 * pantallazos, y el nombre de un menor no tiene por qué estar ahí. Además
 * habría que pedirlo en el servidor, y esta ruta es privada: los datos los
 * trae el navegador con la sesión.
 */
export default function ExpedientePage({ params }: { params: { alumnoId: string } }) {
  return <PantallaExpediente alumnoId={params.alumnoId} />;
}
