'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, Collapse, Stack } from '@mui/material';
import ArrowIcon from '@mui/icons-material/ArrowForwardOutlined';
import ExpandIcon from '@mui/icons-material/ExpandMoreOutlined';
import Link from 'next/link';

/** Una fila de la bandeja de pendientes. */
export interface Alerta {
  clave: string;
  /** `error` solo para lo que tiene consecuencia legal o de seguridad. */
  severidad: 'error' | 'warning' | 'info';
  icono: React.ReactNode;
  titulo: string;
  /** Una sola frase: lo que pasa. El porqué y los nombres van en `lista`. */
  cuerpo: React.ReactNode;
  /**
   * Todo lo demás, plegado por omisión: la explicación, los nombres, las puertas. La alerta dice qué pasa en una
   * línea; quien quiere saber más lo despliega. Antes iba todo abierto y una mañana con tres avisos empujaba los
   * indicadores a la tercera pantalla del teléfono.
   */
  lista?: { etiqueta: string; contenido: React.ReactNode };
  destino?: { href: string; etiqueta: string };
}

/** Orden de la bandeja: lo legal y de seguridad primero, lo informativo al final. */
const PESO_SEVERIDAD: Record<Alerta['severidad'], number> = { error: 0, warning: 1, info: 2 };

/** Estable: dentro de cada severidad se respeta el orden en que se agregaron. */
export function ordenarAlertas(lista: readonly Alerta[]): Alerta[] {
  return lista
    .map((a, i) => [a, i] as const)
    .sort(([x, i], [y, j]) => PESO_SEVERIDAD[x.severidad] - PESO_SEVERIDAD[y.severidad] || i - j)
    .map(([a]) => a);
}

/**
 * Una alerta de la bandeja, con su detalle plegable.
 *
 * El enlace va DEBAJO, no en la ranura `action` de MUI: esa ranura es una columna a la derecha y en 375 px parte
 * «Revisar el acceso» en tres líneas al lado del título.
 */
export function AlertaDelPanel({ a }: { a: Alerta }) {
  const [abierta, setAbierta] = React.useState(false);
  const idLista = React.useId();
  return (
    <Alert
      severity={a.severidad}
      icon={a.icono}
      sx={{
        '& .MuiAlert-message': { width: '100%', minWidth: 0 },
        // Una línea de más de ~75 caracteres cansa (capataz: «línea larguísima», 115 en 1366 px).
        '& .MuiAlert-message p': { maxWidth: '58ch' },
      }}
    >
      <AlertTitle sx={{ fontWeight: 700 }}>{a.titulo}</AlertTitle>
      {a.cuerpo}
      {a.lista && (
        <Collapse in={abierta} id={idLista}>
          <Box sx={{ mt: 1 }}>{a.lista.contenido}</Box>
        </Collapse>
      )}
      {(a.destino || a.lista) && (
        <Stack direction="row" sx={{ mt: 1, ml: -1, flexWrap: 'wrap', gap: 1 }}>
          {a.destino && (
            <Button size="small" component={Link} href={a.destino.href} endIcon={<ArrowIcon />}>
              {a.destino.etiqueta}
            </Button>
          )}
          {a.lista && (
            <Button
              size="small"
              color="inherit"
              onClick={() => setAbierta((v) => !v)}
              aria-expanded={abierta}
              aria-controls={idLista}
              // El rótulo largo dice de qué trata el detalle; el botón dice solo «Detalle» para que no se parta en dos
              // renglones en el teléfono.
              aria-label={abierta ? 'Ocultar el detalle' : `Detalle: ${a.lista.etiqueta}`}
              endIcon={
                <ExpandIcon
                  sx={{
                    transform: abierta ? 'rotate(180deg)' : 'none',
                    transition: 'transform var(--ae-dur-normal) var(--ae-curva)',
                  }}
                />
              }
              sx={{ color: 'var(--ae-texto-suave)' }}
            >
              {abierta ? 'Ocultar' : 'Detalle'}
            </Button>
          )}
        </Stack>
      )}
    </Alert>
  );
}
