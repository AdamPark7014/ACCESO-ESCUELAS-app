'use client';

import * as React from 'react';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v14-appRouter';
import { paletaDeMarca } from '@escuela/diseno';
import { crearTema, type MarcaColegio } from './tema';
import { ProveedorMarcaColegio } from './contexto-marca';
import { ProveedorAvisos, ProveedorConfirmar, ProveedorDensidad, useDensidad } from './ui';

/**
 * Los proveedores del panel, en el orden en que se necesitan.
 *
 *   densidad → tema (depende de la densidad) → avisos → confirmar
 *
 * El color pasa por `paletaDeMarca()` dentro de `crearTema`, así que un colegio
 * puede subir el amarillo que quiera sin dejar la interfaz ilegible.
 *
 * ── De dónde sale la marca ──
 *
 * `marca` como prop es solo el valor de arranque. El de verdad llega de la API
 * y **no puede llegar aquí por props**: quién es el colegio depende de la
 * sesión, y la sesión la resuelve `SesionGuard`, que este componente envuelve.
 * El dato lo necesita el de fuera y lo descubre el de dentro.
 *
 * Por eso el estado se declara aquí y se rellena desde abajo:
 * `SincronizarMarcaDelColegio`, montado ya dentro del guard, publica el color
 * por contexto y el tema se reconstruye solo. Ver `contexto-marca.tsx`.
 */
export function Proveedores({
  children,
  marca: marcaInicial,
}: {
  children: React.ReactNode;
  marca?: MarcaColegio;
}) {
  const [marca, setMarca] = React.useState<MarcaColegio | undefined>(marcaInicial);
  // `aplicar` va en el valor memoizado porque `SincronizarMarcaDelColegio` lo
  // tiene en las dependencias de su efecto: una identidad nueva en cada render
  // volvería a pedir la marca sin parar.
  const valorMarca = React.useMemo(() => ({ marca, aplicar: setMarca }), [marca]);

  return (
    // Sin esto, Next inserta el CSS de emotion después del pintado y la
    // primera vista del panel sale sin estilos durante un instante.
    <AppRouterCacheProvider options={{ key: 'mui' }}>
      <ProveedorMarcaColegio value={valorMarca}>
        <ProveedorDensidad>
          <ConTema marca={marca}>
            <ProveedorAvisos>
              <ProveedorConfirmar>{children}</ProveedorConfirmar>
            </ProveedorAvisos>
          </ConTema>
        </ProveedorDensidad>
      </ProveedorMarcaColegio>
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
      <MarcaEnLasVariables color={marca?.color} />
      <ColorDeLaBarraDelNavegador color={marca?.color} />
      {children}
    </ThemeProvider>
  );
}

/**
 * Pinta el color del colegio en la **capa CSS**, no solo en el tema de MUI.
 *
 * ── Por qué hacen falta las dos cosas ──
 *
 * `crearTema()` deja el color en la paleta de MUI, y con eso se visten los
 * componentes de MUI. Pero medio sistema de diseño no pasa por MUI: los
 * tokens `--ae-*` de `packages/diseno` los consume CSS puro —el chasis, la
 * guía de estilo, el monograma, cada `sx` que escribe `var(--ae-primario)`—.
 * Esos salen de archivos estáticos y no saben nada de la sesión.
 *
 * Con solo el tema, un colegio verde veía **el nombre y el escudo suyos sobre
 * una interfaz azul**: comprobado en vivo con Xicoténcatl, `--ae-primario`
 * seguía en `#0f5c9c`. La marca a medias es peor que ninguna.
 *
 * Se sobrescriben los cinco `--marca-primario*` y nada más, porque
 * `tokens.base.css` deriva de ahí todo lo demás —enlaces, foco, fondos
 * tenues—. Un solo punto de entrada, igual que en la capa de archivos.
 *
 * El color pasa antes por `paletaDeMarca()`, que es quien impide que el
 * colegio del amarillo canario acabe con texto ilegible: devuelve el relleno
 * tal cual y una tinta corregida a 4.5:1 para lo que se lee.
 *
 * **El semáforo de acceso no se toca.** Permitido, denegado y retardo viven en
 * `dominio.css` y no derivan de la marca, a propósito: ver el principio en
 * `docs/PLAN.md`. Una señal de seguridad no depende del gusto del cliente.
 */
function MarcaEnLasVariables({ color }: { color?: string }) {
  React.useEffect(() => {
    const raiz = document.documentElement;
    const claves = [
      '--marca-primario',
      '--marca-primario-sobre-claro',
      '--marca-primario-contraste',
      '--marca-primario-oscuro',
      '--marca-primario-claro',
    ] as const;

    if (!color) {
      // Sin color propio se retiran las sobrescrituras y vuelve a mandar
      // `marca/base.css`. Importa al cerrar sesión: si no, el azul de la
      // pantalla de entrada se quedaría con el verde del colegio anterior.
      for (const k of claves) raiz.style.removeProperty(k);
      return;
    }

    let p;
    try {
      p = paletaDeMarca(color);
    } catch {
      // Un hex inválido en la base de datos no puede dejar la interfaz sin
      // color: se ignora y manda el de omisión.
      for (const k of claves) raiz.style.removeProperty(k);
      return;
    }

    raiz.style.setProperty('--marca-primario', p.relleno);
    raiz.style.setProperty('--marca-primario-sobre-claro', p.tinta);
    raiz.style.setProperty('--marca-primario-contraste', p.contraste);
    raiz.style.setProperty('--marca-primario-oscuro', p.oscuro);
    raiz.style.setProperty('--marca-primario-claro', p.claro);

    return () => {
      for (const k of claves) raiz.style.removeProperty(k);
    };
  }, [color]);

  return null;
}

/**
 * Mantiene el `<meta name="theme-color">` pegado al color que de verdad se
 * pinta arriba del todo.
 *
 * ── Qué problema resuelve ──
 *
 * `viewport.themeColor` del layout es estático: se decide al compilar, y en un
 * producto que cada colegio viste con su identidad eso no puede seguir a nadie.
 * `app/manifest.ts` explica por qué el manifiesto tampoco puede resolverlo (es
 * una ruta estática, y el navegador la pide sin sesión).
 *
 * Lo que sí se puede es mirar el CSS ya resuelto. `--ae-superficie` es el color
 * de la `AppBar`, y su valor sale de la capa de marca (`marca/*.css`), así que
 * leerlo del documento es leer la marca del colegio tal y como se está
 * pintando: si mañana la marca llega de la API y cambia esa capa, esto la sigue
 * sin tocar nada.
 *
 * Se lee de `--ae-superficie` y no del primario a propósito: el cromo del
 * navegador está pegado al borde superior de la aplicación, y lo que hay ahí es
 * la superficie. Pintarlo del color de marca dejaba una costura visible entre
 * la barra del navegador y la barra de la aplicación.
 */
function ColorDeLaBarraDelNavegador({ color }: { color?: string }) {
  /* Este efecto no llevaba lista de dependencias, o sea que corría **en cada
     render** del árbol de proveedores, y lo primero que hace es
     `getComputedStyle()`, que obliga al navegador a recalcular estilos en ese
     mismo instante. Un trabajo síncrono de layout colgado de cada repintado.

     Solo hace falta cuando cambia el color de marca del colegio, que es lo
     único que puede mover `--ae-superficie`. De ahí la dependencia: la misma
     que usa `MarcaEnLasVariables` justo arriba, y por el mismo motivo. */
  React.useEffect(() => {
    let cuadro = 0;

    /**
     * Escribe el `theme-color` con el token ya resuelto.
     *
     * Devuelve `false` si el token todavía no resuelve —el CSS aún no ha
     * entrado—, y entonces se reintenta UNA vez en el cuadro siguiente. Si
     * tampoco, se deja el valor estático del layout: un `theme-color` vacío
     * hace que el navegador vuelva a su gris por omisión, que es peor que un
     * valor de arranque correcto.
     *
     * El reintento repone a mano la red de seguridad que antes daba la falta de
     * dependencias, sin su precio: aquella corría en cada render del árbol
     * entero para cubrir un caso que solo puede darse al montar.
     */
    const aplicar = (): boolean => {
      const pintado = getComputedStyle(document.documentElement)
        .getPropertyValue('--ae-superficie')
        .trim();
      if (!pintado) return false;

      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
      }
      if (meta.content !== pintado) meta.content = pintado;
      return true;
    };

    if (!aplicar()) cuadro = requestAnimationFrame(() => void aplicar());
    return () => cancelAnimationFrame(cuadro);
    // `color` está en las dependencias, no dentro: lo que se lee es el token ya
    // resuelto en el documento, y ese token cambia justo cuando cambia `color`.
  }, [color]);

  return null;
}
