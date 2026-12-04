'use client';

import * as React from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import type { ClavePendiente, Pendiente, TonoPendiente } from './pendientes';

/**
 * La tira «lo pendiente», debajo del saludo y encima de las tarjetas.
 *
 * Cuatro casillas de altura fija —dos por renglón a 390 px, cuatro en
 * escritorio— para que la tarjeta del hijo siga entrando en la primera
 * pantalla: la pregunta número uno sigue siendo «¿llegó?». Cada casilla es un
 * enlace a su sección (no un botón que haga algo), así que el lector de
 * pantalla la anuncia como tal y el teclado la recorre en orden.
 *
 * El color sale de los tonos de aviso del sistema de diseño, **nunca** del
 * semáforo de acceso: verde/ámbar/rojo de la puerta significan otra cosa.
 */

const ICONO: Record<ClavePendiente, React.ReactNode> = {
  avisos: <NotificationsNoneIcon fontSize="inherit" />,
  pagos: <PaymentsOutlinedIcon fontSize="inherit" />,
  entregas: <AssignmentOutlinedIcon fontSize="inherit" />,
  permisos: <VerifiedUserOutlinedIcon fontSize="inherit" />,
};

const ESTILO: Record<TonoPendiente, { fondo: string; tinta: string; borde: string }> = {
  urgente: { fondo: 'var(--ae-peligro-fondo)', tinta: 'var(--ae-peligro)', borde: 'var(--ae-peligro)' },
  atencion: { fondo: 'var(--ae-aviso-fondo)', tinta: 'var(--ae-aviso)', borde: 'var(--ae-borde)' },
  ok: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-exito)', borde: 'var(--ae-borde)' },
  cargando: { fondo: 'var(--ae-superficie)', tinta: 'var(--ae-texto-tenue)', borde: 'var(--ae-borde)' },
};

function irA(ancla: string) {
  const destino = document.getElementById(ancla);
  if (!destino) return;
  const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  destino.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  // El foco viaja con el desplazamiento; si no, el teclado se queda arriba.
  destino.focus({ preventScroll: true });
}

export function ResumenPendientes({ pendientes }: { pendientes: Pendiente[] }) {
  return (
    <Box
      component="nav"
      aria-label="Lo pendiente"
      sx={{
        display: 'grid',
        gap: 1,
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
      }}
    >
      {pendientes.map((p) => {
        const e = ESTILO[p.tono];
        return (
          <ButtonBase
            key={p.clave}
            component="a"
            href={`#${p.ancla}`}
            onClick={(ev: React.MouseEvent) => {
              ev.preventDefault();
              irA(p.ancla);
            }}
            aria-label={`${p.cifra} ${p.texto}. Ir a la sección.`}
            aria-busy={p.tono === 'cargando' || undefined}
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
              textAlign: 'left',
              gap: 1,
              // 80 en el teléfono: ahí la casilla lleva dos renglones de texto (cifra + dos líneas de
              // apoyo) y su alto no debe cambiar entre «Consultando» y la frase final.
              minHeight: { xs: 80, md: 64 },
              px: 1.5,
              py: 1.25,
              borderRadius: 'var(--ae-radio-md)',
              bgcolor: e.fondo,
              border: '1px solid',
              borderColor: e.borde,
              transition: 'border-color var(--ae-dur-rapida) var(--ae-curva)',
              '&:hover': { borderColor: 'var(--ae-borde-fuerte)' },
              '&.Mui-focusVisible': {
                outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                outlineOffset: 'var(--ae-foco-separacion)',
              },
            }}
          >
            <Box
              aria-hidden
              sx={{ display: 'flex', color: e.tinta, fontSize: 'var(--ae-texto-lg)', pt: 0.25 }}
            >
              {ICONO[p.clave]}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="span"
                className="ae-cifras"
                sx={{
                  display: 'block',
                  fontWeight: 800,
                  fontSize: 'var(--ae-texto-base)',
                  lineHeight: 'var(--ae-interlinea-apretada)',
                  color: p.tono === 'ok' || p.tono === 'cargando' ? 'var(--ae-texto)' : e.tinta,
                  overflowWrap: 'anywhere',
                }}
              >
                {p.cifra}
              </Typography>
              {/* Un espacio entre los dos bloques: el nombre accesible («aria-label») tiene que contener el texto visible tal
                  cual lo lee axe, que une los dos spans sin hueco («Al díaSin avisos») si no hay un espacio. */}
              {' '}
              <Typography
                component="span"
                variant="caption"
                sx={{ display: 'block', color: 'var(--ae-texto-suave)', lineHeight: 1.3 }}
              >
                {p.texto}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
