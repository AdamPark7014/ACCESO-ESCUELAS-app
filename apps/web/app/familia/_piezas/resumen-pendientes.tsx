'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import LoginOutlinedIcon from '@mui/icons-material/LoginOutlined';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import FaceRetouchingNaturalOutlinedIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import type { Modulo } from '@escuela/diseno';
import { IconoModulo } from '../../../components/ui';
import type { Casilla, ClaveCasilla, TonoCasilla } from './pendientes';

/**
 * La tira de resumen, debajo del saludo y encima de «Hoy».
 *
 * Cuatro casillas —dos por renglón en el teléfono, hasta cuatro en una fila en
 * pantalla ancha— y **cada una lleva a algo**: «Hoy», la bandeja, los pagos o
 * el permiso de rostro. Una cifra que no lleva a ningún lado es decoración.
 *
 * El icono va en el color de su módulo (asistencia, avisos, dinero, acceso) y
 * nunca en gris. El tono de la casilla sale de los tonos de aviso del sistema,
 * **jamás** del semáforo de acceso: verde, ámbar y rojo de la puerta significan
 * permitido, retardo y denegado, y no se prestan para otra cosa.
 *
 * Mientras una fuente carga, la casilla es un esqueleto del mismo alto; si
 * falla, la casilla es un botón «Reintentar». Nunca un «Consultando…» eterno.
 */

const MODULO: Record<ClaveCasilla, { modulo: Modulo; icono: React.ReactNode }> = {
  entradas: { modulo: 'asistencia', icono: <LoginOutlinedIcon /> },
  avisos: { modulo: 'avisos', icono: <NotificationsNoneOutlinedIcon /> },
  pagos: { modulo: 'dinero', icono: <PaymentsOutlinedIcon /> },
  rostro: { modulo: 'acceso', icono: <FaceRetouchingNaturalOutlinedIcon /> },
};

const ESTILO: Record<TonoCasilla, { fondo: string; tinta: string; borde: string }> = {
  urgente: { fondo: 'var(--ae-peligro-fondo)', tinta: 'var(--ae-peligro)', borde: 'var(--ae-peligro)' },
  atencion: { fondo: 'var(--ae-aviso-fondo)', tinta: 'var(--ae-aviso)', borde: 'var(--ae-borde)' },
  ok: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-texto)', borde: 'var(--ae-borde)' },
  neutro: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-texto)', borde: 'var(--ae-borde)' },
  cargando: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-texto)', borde: 'var(--ae-borde)' },
  error: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-texto)', borde: 'var(--ae-borde)' },
};

/** Alto de una casilla: dos renglones de apoyo en el teléfono, uno en pantalla ancha. */
export const ALTO_CASILLA = { xs: 84, md: 72 } as const;

function irA(ancla: string) {
  const destino = document.getElementById(ancla);
  if (!destino) return;
  const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  destino.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  // El foco viaja con el desplazamiento; si no, el teclado se queda arriba.
  destino.focus({ preventScroll: true });
}

function Contenido({ casilla }: { casilla: Casilla }) {
  const e = ESTILO[casilla.tono];
  const { modulo, icono } = MODULO[casilla.clave];
  return (
    <>
      <IconoModulo modulo={modulo} tamano={32}>
        {casilla.tono === 'error' ? <RefreshIcon /> : icono}
      </IconoModulo>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          className="ae-cifras"
          sx={{
            display: 'block',
            fontWeight: 700,
            fontSize: 'var(--ae-texto-base)',
            lineHeight: 'var(--ae-interlinea-apretada)',
            color: casilla.tono === 'atencion' || casilla.tono === 'urgente' ? e.tinta : 'var(--ae-texto)',
            overflowWrap: 'anywhere',
          }}
        >
          {casilla.cifra}
        </Typography>
        {/* Un espacio entre los dos bloques: el nombre accesible tiene que contener el texto visible tal cual lo
            lee axe, que une los dos spans sin hueco («Al díaSin avisos») si no lo hay. */}{' '}
        <Typography
          component="span"
          variant="body2"
          sx={{ display: 'block', color: 'var(--ae-texto-suave)', lineHeight: 1.3, mt: 0.25 }}
        >
          {casilla.tono === 'error' ? 'Toca para reintentar' : casilla.texto}
        </Typography>
      </Box>
    </>
  );
}

export function ResumenDeLaFamilia({
  casillas,
  onReintentar,
}: {
  casillas: Casilla[];
  onReintentar: (clave: ClaveCasilla) => void;
}) {
  if (casillas.length === 0) return null;
  return (
    <Box
      component="nav"
      aria-label="Resumen"
      sx={{
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: {
          xs: 'repeat(2, minmax(0, 1fr))',
          // Siempre cuatro pistas: si un 403 esconde una casilla, las demás no se estiran a todo el ancho.
          md: 'repeat(4, minmax(0, 1fr))',
        },
      }}
    >
      {casillas.map((c) => {
        if (c.tono === 'cargando') {
          return (
            <Skeleton
              key={c.clave}
              variant="rounded"
              role="status"
              aria-busy
              aria-label="Cargando el resumen"
              sx={{ height: ALTO_CASILLA, borderRadius: 'var(--ae-radio-md)', transform: 'none' }}
            />
          );
        }

        const e = ESTILO[c.tono];
        const comun = {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          textAlign: 'left',
          gap: 1.5,
          minHeight: ALTO_CASILLA,
          px: 1.5,
          py: 1.25,
          borderRadius: 'var(--ae-radio-md)',
          bgcolor: e.fondo,
          border: '1px solid',
          borderColor: e.borde,
          transition: 'border-color var(--ae-dur-rapida) var(--ae-curva)',
          '&:hover': { borderColor: 'var(--ae-borde-fuerte)' },
          '&:active': { bgcolor: 'var(--ae-superficie-hundida)' },
          '&.Mui-focusVisible': {
            outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
            outlineOffset: 'var(--ae-foco-separacion)',
          },
        } as const;

        const etiqueta =
          c.tono === 'error'
            ? `${c.cifra}. ${c.texto}. Toca para reintentar.`
            : `${c.cifra} ${c.texto}.`;

        if (c.tono === 'error') {
          return (
            <ButtonBase key={c.clave} onClick={() => onReintentar(c.clave)} aria-label={etiqueta} sx={comun}>
              <Contenido casilla={c} />
            </ButtonBase>
          );
        }

        if ('ruta' in c.destino) {
          return (
            <ButtonBase key={c.clave} component={Link} href={c.destino.ruta} aria-label={etiqueta} sx={comun}>
              <Contenido casilla={c} />
            </ButtonBase>
          );
        }

        const ancla = c.destino.ancla;
        return (
          <ButtonBase
            key={c.clave}
            component="a"
            href={`#${ancla}`}
            onClick={(ev: React.MouseEvent) => {
              ev.preventDefault();
              irA(ancla);
            }}
            aria-label={etiqueta}
            sx={comun}
          >
            <Contenido casilla={c} />
          </ButtonBase>
        );
      })}
    </Box>
  );
}
