'use client';

import * as React from 'react';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v14-appRouter';
import { crearTema, type MarcaColegio } from './tema';
import { ProveedorAvisos, ProveedorConfirmar, ProveedorDensidad, useDensidad } from './ui';

/**
 * Los proveedores del panel, en el orden en que se necesitan.
 *
 *   densidad → tema (depende de la densidad) → avisos → confirmar
 *
 * `MarcaColegio` entra por props para que el día que la marca venga de la API
 * —color y logo por tenant— solo cambie quién llama a esto, no el tema. El
 * color pasa por `paletaDeMarca()` dentro de `crearTema`, así que un colegio
 * puede subir el amarillo que quiera sin dejar la interfaz ilegible.
 */
export function Proveedores({
  children,
  marca,
}: {
  children: React.ReactNode;
  marca?: MarcaColegio;
}) {
  return (
    // Sin esto, Next inserta el CSS de emotion después del pintado y la
    // primera vista del panel sale sin estilos durante un instante.
    <AppRouterCacheProvider options={{ key: 'mui' }}>
      <ProveedorDensidad>
        <ConTema marca={marca}>
          <ProveedorAvisos>
            <ProveedorConfirmar>{children}</ProveedorConfirmar>
          </ProveedorAvisos>
        </ConTema>
      </ProveedorDensidad>
    </AppRouterCacheProvider>
  );
}

/** Separado porque `useDensidad()` tiene que leerse ya dentro del proveedor. */
function ConTema({ children, marca }: { children: React.ReactNode; marca?: MarcaColegio }) {
  const { densidad } = useDensidad();
  // El tema se reconstruye solo cuando cambia la densidad o la marca. Sin el
  // memo se recrea en cada render y emotion vuelve a serializar todo.
  const tema = React.useMemo(() => crearTema(densidad, marca), [densidad, marca]);

  return (
    <ThemeProvider theme={tema}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
