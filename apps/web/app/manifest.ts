import type { MetadataRoute } from 'next';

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
    background_color: '#f5f7f9',
    theme_color: '#0f5c9c',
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
