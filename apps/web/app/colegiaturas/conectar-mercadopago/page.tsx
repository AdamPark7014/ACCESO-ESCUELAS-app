'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert, Button, Stack } from '@mui/material';

import { Cargando, Pagina } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { colegiaturas } from '../../../lib/api';

/**
 * Vuelta del alta en Mercado Pago (la `MP_REDIRECT_URI` apunta aquí). Trae
 * `code` y `state`; el servidor valida el `state` firmado (plantel, usuario y
 * caducidad) y guarda los tokens cifrados. El plantel sale del propio `state`
 * para que también funcione desde la consola de la plataforma.
 */
function Conectar() {
  const router = useRouter();
  const params = useSearchParams();
  const yo = useUsuario();
  const [estado, setEstado] = React.useState<'conectando' | 'listo' | 'error'>('conectando');
  const [mensaje, setMensaje] = React.useState('');
  const hecho = React.useRef(false);

  React.useEffect(() => {
    if (!yo || hecho.current) return;
    hecho.current = true;
    const code = params.get('code') ?? '';
    const state = params.get('state') ?? '';
    let tenantId = yo.tenantId ?? '';
    try {
      tenantId =
        atob(state.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')).split('.')[0] || tenantId;
    } catch {
      /* el servidor rechazará el state */
    }
    colegiaturas
      .conectarMercadoPago(tenantId, code, state)
      .then(() => setEstado('listo'))
      .catch((e: Error) => {
        setEstado('error');
        setMensaje(e.message);
      });
  }, [yo, params]);

  const volver = yo?.rol === 'SUPER_ADMIN' ? '/consola' : '/colegiaturas';
  return (
    <Pagina titulo="Conectar Mercado Pago">
      {estado === 'conectando' && (
        <Cargando etiqueta="Conectando la cuenta del colegio…" alto={160} />
      )}
      {estado !== 'conectando' && (
        <Stack spacing={2}>
          <Alert severity={estado === 'listo' ? 'success' : 'error'}>
            {estado === 'listo'
              ? 'Listo: el colegio ya recibe pagos con Mercado Pago.'
              : `No se conectó: ${mensaje}`}
          </Alert>
          <div>
            <Button variant="contained" onClick={() => router.replace(volver)}>
              Volver
            </Button>
          </div>
        </Stack>
      )}
    </Pagina>
  );
}

export default function ConectarMercadoPagoPage() {
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando…" alto={160} />}>
      <Conectar />
    </React.Suspense>
  );
}
