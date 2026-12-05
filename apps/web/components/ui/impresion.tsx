'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { GlobalStyles } from '@mui/material';

/**
 * Imprimir SOLO un documento (un recibo, un corte), no la pantalla entera.
 *
 * El botón «Imprimir» del recibo llamaba `window.print()` sin estilos de
 * impresión: el PDF salía con el menú lateral y toda la pantalla de caja
 * (recorrido del 05-12-2026, B-22). Cubrir cada pantalla con `@media print`
 * no escala; aquí el documento se pinta en una raíz propia colgada del
 * `body`, invisible en pantalla, y al imprimir se esconde todo lo demás:
 *
 *     body > *:not(.ae-solo-impresion) { display: none }
 *
 * Por eso lo impreso es lo que se ve en el diálogo (el mismo componente), y
 * no depende de qué tan alto sea el menú ni de si hay un diálogo abierto.
 *
 * Uso: `activo` pasa a `true` al pulsar «Imprimir»; el componente pinta el
 * documento, espera a que el navegador lo dibuje, llama `window.print()` y al
 * terminar (`afterprint`) avisa con `alTerminar`. Cada pulsación imprime una
 * vez, aunque la anterior no haya avisado.
 *
 * ```tsx
 * const [imprimiendo, setImprimiendo] = React.useState(0);
 * <Button onClick={() => setImprimiendo((n) => n + 1)}>Imprimir</Button>
 * <ImpresionSolo disparo={imprimiendo}><Recibo modo="papel" … /></ImpresionSolo>
 * ```
 */

const ESTILO_IMPRESION = {
  // En pantalla la raíz no existe para nadie.
  '.ae-solo-impresion': { display: 'none' },
  '@media print': {
    'body > *:not(.ae-solo-impresion)': { display: 'none !important' },
    'html, body': {
      background: '#fff !important',
      color: '#111 !important',
      height: 'auto !important',
      overflow: 'visible !important',
    },
    '.ae-solo-impresion': {
      display: 'block !important',
      background: '#fff',
      color: '#111',
    },
    // Las tablas no parten un renglón entre dos hojas.
    '.ae-solo-impresion tr, .ae-solo-impresion li': { breakInside: 'avoid' },
  },
} as const;

export function ImpresionSolo({
  disparo,
  children,
  alTerminar,
}: {
  /** Cada vez que sube, imprime una vez. Con 0 no hace nada. */
  disparo: number;
  /** El documento tal como debe salir en papel (colores fijos, sin tokens de tema oscuro). */
  children: React.ReactNode;
  alTerminar?: () => void;
}) {
  const [raiz, setRaiz] = React.useState<HTMLElement | null>(null);
  const terminar = React.useRef(alTerminar);
  terminar.current = alTerminar;

  // La raíz vive mientras el componente exista: un nodo hijo directo del `body`.
  React.useEffect(() => {
    const el = document.createElement('div');
    el.className = 'ae-solo-impresion';
    document.body.appendChild(el);
    setRaiz(el);
    return () => {
      el.remove();
      setRaiz(null);
    };
  }, []);

  React.useEffect(() => {
    if (!disparo || !raiz) return;
    let cancelado = false;
    const alAcabar = () => terminar.current?.();
    window.addEventListener('afterprint', alAcabar, { once: true });
    // Dos cuadros: React ya pintó el documento y el navegador ya lo maquetó.
    const id = window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (!cancelado) window.print();
      }),
    );
    return () => {
      cancelado = true;
      window.cancelAnimationFrame(id);
      window.removeEventListener('afterprint', alAcabar);
    };
  }, [disparo, raiz]);

  return (
    <>
      <GlobalStyles styles={ESTILO_IMPRESION} />
      {raiz && createPortal(children, raiz)}
    </>
  );
}

/**
 * Colores del papel. Un documento impreso es negro sobre blanco aunque la
 * pantalla esté en tema oscuro, así que el modo «papel» no lee `--ae-*`: los
 * redefine en su raíz y todo lo de adentro (que usa esas variables) los sigue.
 */
export const VARIABLES_DE_PAPEL = {
  '--ae-texto': '#111111',
  '--ae-texto-suave': '#444444',
  '--ae-texto-tenue': '#666666',
  '--ae-borde': '#b9b9b9',
  '--ae-borde-fuerte': '#777777',
  '--ae-superficie-hundida': '#f1f1f1',
  '--ae-peligro': '#a11a12',
  '--ae-exito': '#14532d',
  '--ae-aviso': '#7a4a00',
  color: '#111111',
  backgroundColor: '#ffffff',
} as const;
