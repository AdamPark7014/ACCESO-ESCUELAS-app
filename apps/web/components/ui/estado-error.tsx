'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, Chip, Stack, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import LoginIcon from '@mui/icons-material/Login';
import { normalizarError, sesion, type ErrorNormalizado } from '../../lib/api';

/**
 * La única forma de enseñar un error en el panel.
 *
 * Antes convivían tres: `Alert` en línea en trece pantallas, `Snackbar` en
 * tres, y un `window.prompt` en una. Cada una decía una cosa distinta ante el
 * mismo 403, y ninguna distinguía «Hikvision está caído» de «a nosotros nos
 * falta configurar Hikvision», que son dos llamadas de teléfono distintas.
 *
 * Todo eso lo decide `normalizarError` (en `lib/api.ts`); esto solo lo pinta.
 * Lo importante para quien copie de aquí:
 *
 * - **No enseñes `e.message` a pelo.** Con el bloqueo de consentimiento sale
 *   literalmente `consentimiento_requerido` en la cara del tutor.
 * - **El botón de reintentar solo aparece si reintentar puede funcionar.** Un
 *   403 con botón de reintentar es una broma cruel.
 * - Si la causa es `sesion`, ofrece volver al login en vez de un reintento
 *   que va a fallar igual.
 *
 * ```tsx
 * {error && <EstadoError error={error} onReintentar={cargar} />}
 * ```
 */
export interface PropsEstadoError {
  /** Lo que sea que se atrapó: ErrorApi, Error, cuerpo crudo de la respuesta. */
  error: unknown;
  onReintentar?: () => void;
  /** Compacto para incrustarlo en una tarjeta o una celda. */
  compacto?: boolean;
}

export function EstadoError({ error, onReintentar, compacto = false }: PropsEstadoError) {
  const e: ErrorNormalizado = React.useMemo(() => normalizarError(error), [error]);
  const severidad = e.causa === 'consentimiento' || e.causa === 'permiso' ? 'warning' : 'error';

  function volverAlLogin() {
    sesion.cerrar();
    window.location.href = '/';
  }

  if (compacto) {
    return (
      <Alert severity={severidad} role="alert">
        {e.mensaje}
      </Alert>
    );
  }

  return (
    <Alert
      severity={severidad}
      role="alert"
      action={
        <Stack direction="row" spacing={1}>
          {e.causa === 'sesion' && (
            <Button size="small" startIcon={<LoginIcon />} onClick={volverAlLogin}>
              Entrar
            </Button>
          )}
          {e.reintentable && onReintentar && (
            <Button size="small" startIcon={<RefreshIcon />} onClick={onReintentar}>
              Reintentar
            </Button>
          )}
        </Stack>
      }
    >
      <AlertTitle>{e.titulo}</AlertTitle>
      <Typography variant="body2">{e.mensaje}</Typography>
      {e.accion && (
        <Typography variant="body2" sx={{ mt: 0.5, color: 'var(--ae-texto-suave)' }}>
          {e.accion}
        </Typography>
      )}

      {/* El código del proveedor solo le sirve a quien abre el ticket, pero a
          ese le sirve mucho: sin él, soporte de SYSCOM no puede buscar nada. */}
      {(e.codigoProveedor || e.subsistema || e.motivo) && (
        <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', gap: 0.5 }}>
          {e.codigoProveedor && <Chip size="small" variant="outlined" label={`código ${e.codigoProveedor}`} />}
          {e.subsistema && <Chip size="small" variant="outlined" label={e.subsistema} />}
          {e.motivo && <Chip size="small" variant="outlined" label={e.motivo} />}
        </Stack>
      )}

      {e.original && e.original !== e.mensaje && (
        <Box
          component="details"
          sx={{ mt: 1, fontSize: 'var(--ae-texto-xs)', color: 'var(--ae-texto-tenue)' }}
        >
          <Box component="summary" sx={{ cursor: 'pointer' }}>
            Detalle técnico
          </Box>
          <Box component="code" sx={{ display: 'block', mt: 0.5, wordBreak: 'break-word' }}>
            {e.status ? `HTTP ${e.status} · ` : ''}
            {e.original}
          </Box>
        </Box>
      )}
    </Alert>
  );
}
