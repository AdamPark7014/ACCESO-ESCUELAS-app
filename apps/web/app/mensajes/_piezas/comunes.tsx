'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Typography, useMediaQuery } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { EstadoVacio } from '../../../components/ui';
import { normalizarError } from '../../../lib/api';

/**
 * Piezas que comparten las pantallas de mensajes, comunicados y reportadas.
 */

/** El teléfono: por debajo de 768 px la lista y la conversación son dos pantallas, no dos columnas. */
export const CONSULTA_TELEFONO = '(max-width: 767.95px)';

export function useEsTelefono(): boolean {
  return useMediaQuery(CONSULTA_TELEFONO, { noSsr: true });
}

/**
 * El alto que de verdad se ve, con el teclado abierto. En el teléfono el teclado se come la mitad de la pantalla y
 * `100dvh` no siempre lo descuenta (Chrome de Android y Safari de iPhone no encogen el viewport de diseño); el
 * `visualViewport` sí. Con él, el compositor de una conversación queda pegado encima del teclado y no detrás.
 * Sin `visualViewport` (navegadores viejos) devuelve `null` y manda `100dvh`.
 */
export function useAlturaVisible(activo: boolean): { alto: number; arriba: number } | null {
  const [v, setV] = React.useState<{ alto: number; arriba: number } | null>(null);
  React.useEffect(() => {
    if (!activo || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const poner = () => setV({ alto: Math.round(vv.height), arriba: Math.round(vv.offsetTop) });
    poner();
    vv.addEventListener('resize', poner);
    vv.addEventListener('scroll', poner);
    return () => {
      vv.removeEventListener('resize', poner);
      vv.removeEventListener('scroll', poner);
      setV(null);
    };
  }, [activo]);
  return v;
}

/** Mientras `activo`, la página de atrás no se desplaza (la conversación a pantalla completa es una capa). */
export function useBloquearDesplazamiento(activo: boolean): void {
  React.useEffect(() => {
    if (!activo) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, [activo]);
}

/** El mensaje de un error en palabras de quien lo lee, para un aviso o un renglón (no el cuadro entero). */
export const textoDeError = (e: unknown): string => normalizarError(e).mensaje;

/**
 * Venimos de la lista dentro de esta misma pantalla: «volver» puede ser el atrás del navegador. Si se llegó por un
 * enlace directo (un aviso de la campana) no hay lista detrás y atrás sacaría a la persona de la aplicación.
 */
let abiertoDesdeLaLista = false;
export const marcarAperturaDesdeLaLista = (): void => {
  abiertoDesdeLaLista = true;
};
export function volverALaLista(router: { back: () => void; replace: (href: string) => void }, hrefLista: string): void {
  if (abiertoDesdeLaLista) {
    abiertoDesdeLaLista = false;
    router.back();
  } else {
    router.replace(hrefLista);
  }
}

/** «0 / 2000» al pie de un campo; se vuelve de aviso al acercarse al tope y de error al pasarse. */
export function ContadorDeCaracteres({ largo, maximo, id }: { largo: number; maximo: number; id?: string }) {
  const pasado = largo > maximo;
  const cerca = largo >= maximo * 0.9;
  return (
    <Typography
      id={id}
      variant="caption"
      className="ae-cifras"
      sx={{
        flexShrink: 0,
        color: pasado ? 'var(--ae-peligro)' : cerca ? 'var(--ae-aviso)' : 'var(--ae-texto-tenue)',
        fontWeight: pasado ? 700 : undefined,
      }}
    >
      {largo}/{maximo}
    </Typography>
  );
}

/** Lo que se ve cuando la cuenta no tiene esta pantalla: dice por qué y a dónde volver (nunca una página en blanco). */
export function SinAcceso({
  titulo = 'No tienes acceso a esta pantalla',
  descripcion,
  volver = { href: '/', etiqueta: 'Ir al inicio' },
}: {
  titulo?: string;
  descripcion: React.ReactNode;
  volver?: { href: string; etiqueta: string };
}) {
  return (
    <EstadoVacio
      icono={<LockOutlinedIcon />}
      titulo={titulo}
      descripcion={descripcion}
      accion={
        <Button component={Link} href={volver.href} variant="contained">
          {volver.etiqueta}
        </Button>
      }
    />
  );
}

/** El punto de «sin leer» de una fila o tarjeta: un círculo + texto para el lector de pantalla, nunca solo color. */
export function PuntoNoLeido({ etiqueta = 'Sin leer' }: { etiqueta?: string }) {
  return (
    <Box
      component="span"
      role="img"
      aria-label={etiqueta}
      sx={{
        display: 'inline-block',
        flexShrink: 0,
        width: 10,
        height: 10,
        borderRadius: '50%',
        bgcolor: 'var(--ae-primario)',
      }}
    />
  );
}
