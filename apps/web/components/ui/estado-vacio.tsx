'use client';

import * as React from 'react';
import { Box, Card, CardContent, Stack, Typography } from '@mui/material';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';

/**
 * Lo que se ve cuando no hay nada que ver.
 *
 * Estaba copiado literalmente en doce pantallas, siempre igual: una tarjeta
 * con «No hay X por ahora» en gris y punto muerto. Un vacío sin salida es un
 * callejón: quien lo ve no sabe si el sistema está roto, si le falta permiso,
 * o si simplemente todavía no ha pasado nada.
 *
 * Por eso `accion` importa tanto como el texto. Y por eso `descripcion` debe
 * decir POR QUÉ está vacío —«todavía no se ha sincronizado el inventario»,
 * «no hay marcajes antes de las 7:00»— y no repetir el título.
 *
 * ```tsx
 * <EstadoVacio
 *   titulo="Sin sitios sincronizados"
 *   descripcion="El inventario de puertas se copia desde Hik-Connect. Hasta que se espeje, no hay nada que abrir."
 *   accion={<Button variant="contained" onClick={espejar}>Espejar inventario</Button>}
 * />
 * ```
 */
export interface PropsEstadoVacio {
  titulo: string;
  descripcion?: React.ReactNode;
  /** El botón que saca del vacío. Si de verdad no hay ninguno, mejor explicar por qué. */
  accion?: React.ReactNode;
  icono?: React.ReactNode;
  /** `false` para incrustarlo dentro de una tarjeta que ya existe (p. ej. una tabla). */
  enTarjeta?: boolean;
}

export function EstadoVacio({
  titulo,
  descripcion,
  accion,
  icono,
  enTarjeta = true,
}: PropsEstadoVacio) {
  const cuerpo = (
    <Stack spacing={1.5} alignItems="center" sx={{ textAlign: 'center', py: 4, px: 2 }}>
      <Box
        aria-hidden
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 56,
          height: 56,
          borderRadius: '50%',
          bgcolor: 'var(--ae-superficie-hundida)',
          color: 'var(--ae-texto-tenue)',
          '& svg': { fontSize: 28 },
        }}
      >
        {icono ?? <InboxOutlinedIcon />}
      </Box>
      <Typography variant="h5" component="p">
        {titulo}
      </Typography>
      {descripcion && (
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', maxWidth: '48ch' }}>
          {descripcion}
        </Typography>
      )}
      {accion && <Box sx={{ pt: 1 }}>{accion}</Box>}
    </Stack>
  );

  if (!enTarjeta) return cuerpo;

  return (
    <Card>
      <CardContent>{cuerpo}</CardContent>
    </Card>
  );
}
