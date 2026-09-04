import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import * as React from 'react';
import './globals.css';
import { Proveedores } from '../components/proveedores';
import { Chasis } from '../components/navegacion';
import { SesionGuard } from '../components/sesion-guard';

/**
 * Inter, subconjunto latino. Se carga con `next/font`, que la sirve desde el
 * mismo dominio: sin petición a Google desde el navegador del colegio, sin
 * salto de tipografía al cargar, y sin un tercero viendo quién entra al panel.
 *
 * `variable` la expone como `--ae-fuente-next`, que es lo que consume tanto el
 * tema de MUI como `marca/base.css`. Una sola declaración de fuente para todo.
 */
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--ae-fuente-next',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
});

export const metadata: Metadata = {
  title: {
    default: 'Acceso Escuelas',
    template: '%s · Acceso Escuelas',
  },
  description: 'Acceso facial, asistencia, aula y cobranza para colegios — sobre Hik-Connect for Teams.',
  applicationName: 'Acceso Escuelas',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Acceso Escuelas', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/icono.svg', type: 'image/svg+xml' },
      { url: '/icono-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icono-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/icono-180.png',
  },
  // El panel es una herramienta interna: que no acabe indexado con el
  // formulario de entrada del colegio a la vista.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // El azul institucional. Es lo único de la interfaz que el navegador pinta
  // antes de leer nada de CSS, así que aquí sí va literal.
  themeColor: '#0f5c9c',
  width: 'device-width',
  initialScale: 1,
  // Sin `maximumScale`: capar el zoom en una app que usan padres de todas las
  // edades es exactamente lo que la WCAG 1.4.4 prohíbe.
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={inter.variable}>
      <body>
        <Proveedores>
          <SesionGuard>
            {/* Primer elemento enfocable del documento. Con el menú lateral
                de catorce destinos, sin esto un usuario de teclado tabula
                catorce veces en cada página antes de llegar al contenido. */}
            <a className="ae-saltar" href="#contenido">
              Saltar al contenido
            </a>
            <Chasis>{children}</Chasis>
          </SesionGuard>
        </Proveedores>
      </body>
    </html>
  );
}
