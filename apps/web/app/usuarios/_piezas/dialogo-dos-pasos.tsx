'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import type { UsuarioDelPanel } from '../../../lib/api';
import { MOTIVO_MAXIMO, MOTIVO_MINIMO, motivoLimpio, motivoValido } from './dos-pasos';

/**
 * Restablecer la verificación en dos pasos de OTRA cuenta (la directora perdió el teléfono y no guardó sus códigos).
 *
 * Es lo más delicado que se puede hacer por teléfono: quien llama pidiendo que le quiten el segundo paso es justo lo que
 * intentaría alguien que robó una contraseña. Por eso el diálogo pide el motivo por escrito (queda en la bitácora con
 * quién lo hizo) y recuerda comprobar que es la persona antes de confirmar. Nadie restablece la suya: la regla está en
 * `puedeRestablecerDosPasos` y la API la vuelve a aplicar.
 */
export function DialogoDosPasos({
  usuario,
  guardando,
  onCerrar,
  onRestablecer,
}: {
  usuario: UsuarioDelPanel | null;
  guardando: boolean;
  onCerrar: () => void;
  onRestablecer: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = React.useState('');
  const [tocado, setTocado] = React.useState(false);
  // En el teléfono el diálogo ocupa toda la pantalla, como los demás de la plataforma (no flota con 32 px de aire alrededor).
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));

  React.useEffect(() => {
    setMotivo('');
    setTocado(false);
  }, [usuario?.id]);

  if (!usuario) return null;

  const valido = motivoValido(motivo);
  const largo = motivoLimpio(motivo).length;
  const faltan = MOTIVO_MINIMO - largo;

  return (
    <Dialog open onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="sm" fullScreen={telefono}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setTocado(true);
          if (valido && !guardando) onRestablecer(motivoLimpio(motivo));
        }}
      >
        <DialogTitle>Restablecer la verificación en dos pasos de {usuario.nombre}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div" variant="body2">
              Úsalo cuando {usuario.nombre} perdió su celular y no tiene sus códigos de respaldo. Se borran su verificación y
              sus códigos de respaldo, y se cierran sus sesiones abiertas. Entrará solo con su contraseña y volverá a activar
              la verificación cuando el sistema se lo pida o desde «Mi cuenta».
            </DialogContentText>

            <Alert severity="warning">
              <AlertTitle>Primero comprueba que es esa persona</AlertTitle>
              Hazlo en persona o por una llamada que tú marques. Quien pide que le quiten el segundo paso es justo lo que
              intentaría alguien que se enteró de la contraseña.
            </Alert>

            <TextField
              label="Motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              onBlur={() => setTocado(true)}
              required
              multiline
              minRows={2}
              autoFocus
              fullWidth
              inputProps={{ maxLength: MOTIVO_MAXIMO + 100 }}
              error={(tocado && !valido) || largo > MOTIVO_MAXIMO}
              helperText={
                largo > MOTIVO_MAXIMO
                  ? `Sobran ${largo - MOTIVO_MAXIMO} caracteres.`
                  : tocado && faltan > 0
                    ? `Faltan ${faltan} caracteres. Di qué pasó y cómo comprobaste quién es.`
                    : 'Obligatorio. Queda en la bitácora con tu nombre y la fecha. Ejemplo: «Perdió su celular; se comprobó su identidad en persona».'
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={!valido || guardando} sx={{ whiteSpace: 'nowrap' }}>
            {guardando ? 'Restableciendo…' : 'Restablecer la verificación'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
