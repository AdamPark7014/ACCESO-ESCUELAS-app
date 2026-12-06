'use client';

import * as React from 'react';
import Link from 'next/link';
import { Alert, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutline';
import ShieldIcon from '@mui/icons-material/GppGoodOutlined';
import { ErrorApi } from '../../lib/api';
import { dosPasos, type EstadoDosPasos } from '../../lib/dos-pasos';
import { EstadoError } from '../ui/estado-error';
import { Seccion } from '../ui';

/**
 * «Verificación en dos pasos» en Mi cuenta: si está activa, cuántos códigos de respaldo quedan y a dónde ir; si no, la
 * puerta a activarla. El servidor dice `disponible` (los de `ROLES_CON_2FA`, quien ya la tiene y, con
 * `DOS_PASOS_PARA_TODOS`, todos los demás como opcional: decisión de Adam del 06-12-2026) y `obligatorio` (los de
 * `ROLES_CON_2FA`, con `DOS_PASOS_OBLIGATORIO` encendida).
 */
export function TarjetaDosPasos() {
  const [estado, setEstado] = React.useState<EstadoDosPasos | null>(null);
  const [error, setError] = React.useState<unknown>(null);

  React.useEffect(() => {
    let vigente = true;
    dosPasos
      .estado()
      .then((e) => vigente && setEstado(e))
      .catch((e: unknown) => vigente && setError(e));
    return () => {
      vigente = false;
    };
  }, []);

  // Una sesión de soporte de la plataforma no activa ni desactiva nada (403): no hay tarjeta, y no es un error.
  if (error instanceof ErrorApi && error.status === 403) return null;
  if (error != null) {
    return (
      <Seccion titulo="Verificación en dos pasos">
        <EstadoError error={error} compacto />
      </Seccion>
    );
  }
  if (!estado || (!estado.disponible && !estado.activo)) return null;

  const quedan = estado.respaldoRestantes;
  const pocos = estado.activo && quedan <= 3;

  return (
    <Seccion
      titulo="Verificación en dos pasos"
      descripcion="Además de tu contraseña, al entrar escribes 6 números que te da una aplicación en tu celular. Así nadie entra con solo saber tu contraseña."
    >
      <Card>
        <CardContent>
          <Stack spacing={2} alignItems="flex-start">
            {estado.activo ? (
              <Chip color="success" icon={<CheckCircleIcon />} label="Activada" />
            ) : (
              <Chip icon={<ShieldIcon />} label={estado.obligatorio ? 'Pendiente: tu colegio la pide' : 'Sin activar'} />
            )}
            {estado.activo ? (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {quedan === 0
                  ? 'No te quedan códigos de respaldo.'
                  : `Te ${quedan === 1 ? 'queda 1 código' : `quedan ${quedan} códigos`} de respaldo, por si pierdes o cambias de celular.`}
              </Typography>
            ) : (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Son 3 pasos y toma unos 3 minutos. Te guiamos con cada uno.
              </Typography>
            )}
            {pocos && (
              <Alert severity="warning" sx={{ alignSelf: 'stretch' }}>
                Genera códigos nuevos pronto: sin ellos, si pierdes el celular administración tendrá que restablecer tu cuenta.
              </Alert>
            )}
            <Button component={Link} href="/cuenta/dos-pasos" variant={estado.activo && !pocos ? 'outlined' : 'contained'}>
              {estado.activo ? 'Ver mis códigos de respaldo' : 'Activar la verificación en dos pasos'}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Seccion>
  );
}
