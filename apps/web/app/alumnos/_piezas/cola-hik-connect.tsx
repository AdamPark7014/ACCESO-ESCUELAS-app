'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, Stack, Typography } from '@mui/material';
import { retirosHikConnect, type RetirosHikConnect } from '../../../lib/api';

/**
 * Quien ya no debe estar en Hik-Connect y sigue ahí (crítica 7, auditoría 04-12-2026).
 *
 * - Bajas: el sistema intentó borrar a la persona y Hik-Connect no respondió o no está
 *   configurado. «Reintentar» lo vuelve a pedir.
 * - Rostros revocados: la API de Hik-Connect no trae cómo borrar solo la foto, así que
 *   administración la quita a mano y aquí lo marca como hecho.
 *
 * Si no hay nada pendiente no se pinta nada: no es un módulo, es un aviso de trabajo.
 */
export function ColaHikConnect({ tenantId, alTerminar }: { tenantId: string; alTerminar?: () => void }) {
  const [cola, setCola] = React.useState<RetirosHikConnect | null>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const [mensaje, setMensaje] = React.useState<string | null>(null);

  const cargar = React.useCallback(() => {
    retirosHikConnect
      .pendientes(tenantId)
      .then(setCola)
      .catch(() => setCola(null))
      // Con o sin pendientes, ya se sabe qué se va a pintar: la pantalla puede poner su cuerpo.
      .finally(() => alTerminar?.());
  }, [tenantId, alTerminar]);

  React.useEffect(cargar, [cargar]);

  if (!cola || cola.total === 0) return null;

  const reintentar = async () => {
    setOcupado('reintentar');
    try {
      const r = await retirosHikConnect.reintentar(tenantId);
      setMensaje(r.retirados > 0 ? `Se borraron ${r.retirados} de Hik-Connect.` : 'Hik-Connect todavía no responde. Se vuelve a intentar después.');
    } catch {
      setMensaje('No se pudo reintentar. Prueba en unos minutos.');
    } finally {
      setOcupado(null);
      cargar();
    }
  };

  const hecho = async (alumnoId: string, tipo: 'BAJA' | 'ROSTRO') => {
    setOcupado(alumnoId);
    try {
      await retirosHikConnect.hecho(tenantId, alumnoId, tipo);
    } finally {
      setOcupado(null);
      cargar();
    }
  };

  const fila = (alumnoId: string, nombre: string, explicacion: string, tipo: 'BAJA' | 'ROSTRO') => (
    <Stack
      key={`${tipo}-${alumnoId}`}
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      useFlexGap
      sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', py: 1, borderTop: 1, borderColor: 'divider' }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {nombre}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {explicacion}
        </Typography>
      </Box>
      <Button size="small" variant="outlined" disabled={ocupado !== null} onClick={() => void hecho(alumnoId, tipo)} sx={{ flexShrink: 0 }}>
        Ya lo quité
      </Button>
    </Stack>
  );

  return (
    <Alert severity="warning" sx={{ '& .MuiAlert-message': { width: '100%' } }}>
      <AlertTitle>
        {cola.total === 1 ? 'Una persona sigue en Hik-Connect' : `${cola.total} personas siguen en Hik-Connect`}
      </AlertTitle>
      <Typography variant="body2" sx={{ mb: 1 }}>
        Ya no deberían pasar por el torniquete con su rostro. Mientras sigan ahí, el lector las reconoce.
      </Typography>
      {cola.bajas.map((b) =>
        fila(b.alumnoId, b.nombre, cola.hikConnectConfigurado ? 'Dado de baja. Hik-Connect no confirmó el borrado.' : 'Dado de baja. Hik-Connect no está conectado: bórralo allá.', 'BAJA'),
      )}
      {cola.rostros.map((r) => fila(r.alumnoId, r.nombre, 'Su familia retiró el permiso del rostro. Quita la foto en Hik-Connect.', 'ROSTRO'))}
      {cola.bajas.length > 0 && cola.hikConnectConfigurado && (
        <Button size="small" sx={{ mt: 1 }} disabled={ocupado !== null} onClick={() => void reintentar()}>
          Reintentar los borrados
        </Button>
      )}
      {mensaje && (
        <Typography variant="body2" role="status" sx={{ mt: 1 }}>
          {mensaje}
        </Typography>
      )}
    </Alert>
  );
}
