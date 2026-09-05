import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import * as React from 'react';
import { MARCA_BASE } from '@escuela/diseno';
import './globals.css';
import { Proveedores } from '../components/proveedores';
import { Chasis } from '../components/navegacion';
import { SesionGuard } from '../components/sesion-guard';
import { SincronizarMarcaDelColegio } from '../components/sincronizar-marca';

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
  /**
   * El color con el que el navegador pinta su propio cromo.
   *
   * Era el azul de marca escrito a mano, y estaba mal por dos motivos a la vez.
   * El de producto: en un sistema white-label, un hex de marca a fuego le pone
   * la barra azul al colegio que contrató rojo. Y el de diseño, que es el que
   * se ve todos los días: **la barra superior de esta aplicación es blanca**
   * —`MuiAppBar` se pinta con `--ae-superficie`, ver `components/tema.ts`—, así
   * que el azul dejaba una costura entre el cromo del navegador y la primera
   * fila de la pantalla.
   *
   * El valor correcto es la superficie, que además no depende de la marca. Sale
   * del espejo de la paleta y no de un literal. Este es solo el valor de
   * arranque: `Proveedores` lo vuelve a sincronizar en el cliente con el color
   * que de verdad esté pintado, que es lo que hace que siga a la marca del
   * colegio cuando la haya.
   */
  themeColor: MARCA_BASE['--marca-neutro-0'],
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
            {/* No pinta nada: trae el color y el escudo del colegio y los
                publica hacia el tema, que se construye más arriba y por eso
                no puede pedirlos él mismo. */}
            <SincronizarMarcaDelColegio />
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
