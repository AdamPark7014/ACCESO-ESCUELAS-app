import type { MetadataRoute } from 'next';
import { MARCA_BASE } from '@escuela/diseno';

/**
 * Manifiesto de aplicación instalable.
 *
 * ── Para quién ──
 *
 * Para el tutor, sobre todo. Un papá que abre el portal dos veces al día desde
 * la fila de la salida no va a teclear una URL: la quiere en la pantalla de
 * inicio. Y para la caseta, que se instala en modo `standalone` para que el
 * operador no tenga la barra del navegador ocupando 60 px de una pantalla que
 * se lee de lejos.
 *
 * Sin librerías de PWA: no hay service worker ni caché offline, y es a
 * propósito. Una caché de datos escolares en un dispositivo compartido de
 * recepción es un problema de privacidad, no una mejora. Esto solo declara
 * cómo se instala, no guarda nada.
 *
 * ── El `theme_color` y el problema del producto white-label ──
 *
 * Aquí había `theme_color: '#0f5c9c'` escrito a mano: el azul del producto. En
 * un producto que cada colegio viste con SU color, eso significa que un colegio
 * de marca roja instala una aplicación con la barra azul de otro.
 *
 * **Por qué no se arregla con un manifiesto por inquilino.** Dos razones
 * independientes, y las dos bastan:
 *
 *  1. `app/manifest.ts` es una ruta estática de Next: se genera en la
 *     compilación y no recibe petición, así que no puede leer cabeceras ni
 *     saber a qué colegio se le está sirviendo.
 *  2. Aunque pudiera, el navegador pide `/manifest.webmanifest` **sin sesión**.
 *     El inquilino tendría que deducirse del nombre de host y consultarse
 *     contra la API antes de responder — un middleware y una ruta que hoy no
 *     existen, y ninguna de las dos cosas está en el chasis.
 *
 * **Lo que sí se arregla, y deja de ser un problema.** El color de la barra no
 * tiene por qué ser el de la marca: tiene que ser el del BORDE SUPERIOR de la
 * aplicación, para que no haya una costura entre el cromo del navegador y la
 * pantalla. Y ese borde es la `AppBar`, que en este tema se pinta con
 * `--ae-superficie` (ver `components/tema.ts`), no con el primario. Así que el
 * azul no solo era un problema de white-label: era un color que no coincidía
 * con nada de lo que hay debajo.
 *
 * Con la superficie, el manifiesto deja de depender de la marca y el fallo
 * desaparece en vez de quedarse aplazado. Y para el colegio que además cambie
 * sus neutros, `components/proveedores.tsx` sincroniza en caliente el
 * `<meta name="theme-color">` del documento con el valor que de verdad esté
 * pintado — eso sí sigue a la marca, porque se lee del CSS ya resuelto.
 *
 * Los dos colores salen del espejo de la paleta, no de un literal: si alguien
 * cambia la marca base, esto la sigue sin que haya que acordarse.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Acceso Escuelas',
    short_name: 'Acceso',
    description:
      'Control de acceso, asistencia, aula y cobranza del colegio. Para familias y personal.',
    lang: 'es-MX',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    // El fondo del arranque es el de la página; la barra, la superficie sobre
    // la que se apoya la `AppBar`. Ninguno de los dos es el color de marca.
    background_color: MARCA_BASE['--marca-neutro-50'],
    theme_color: MARCA_BASE['--marca-neutro-0'],
    categories: ['education', 'productivity'],
    icons: [
      // El SVG escala a cualquier densidad; los PNG son el respaldo para los
      // sitios donde Android todavía no acepta SVG en el manifiesto.
      { src: '/icono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // El icono enmascarable lleva el margen del 20 % que Android recorta;
      // sin uno específico, el sistema recorta el normal y se come el dintel.
      { src: '/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Mis avisos', short_name: 'Avisos', url: '/familia/avisos' },
      { name: 'Asistencia de hoy', short_name: 'Asistencia', url: '/asistencia' },
    ],
  };
}
