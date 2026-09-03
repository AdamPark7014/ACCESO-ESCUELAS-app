import type { Metadata } from 'next';
import * as React from 'react';
import { Proveedores } from '../components/proveedores';
import { Navegacion } from '../components/navegacion';
import { SesionGuard } from '../components/sesion-guard';

export const metadata: Metadata = {
  title: 'ACCESO-ESCUELAS',
  description: 'Acceso facial, asistencia y aula para colegios — Hik-Connect for Teams',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body style={{ margin: 0 }}>
        <Proveedores>
          <SesionGuard>
            <Navegacion />
            <main style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>{children}</main>
          </SesionGuard>
        </Proveedores>
      </body>
    </html>
  );
}
