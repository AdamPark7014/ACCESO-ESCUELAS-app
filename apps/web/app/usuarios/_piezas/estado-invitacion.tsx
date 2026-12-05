'use client';

import * as React from 'react';
import { Chip, Stack, Tooltip, Typography } from '@mui/material';
import type { UsuarioDelPanel } from '../../../lib/api';
import { fechaCorta } from '../../../lib/reloj';
import { estadoDeInvitacion } from './filtro';
import { ultimoAccesoLegible } from './roles';

/**
 * La columna «Última entrada»: si ya entró, cuándo; si no, en qué va su invitación. «Nunca ha entrado» a secas
 * no decía si el correo salió, si caducó o si nadie se lo mandó, que es lo que quien administra necesita saber
 * para decidir si reenviar.
 */
export function EntradaDeCuenta({ u }: { u: UsuarioDelPanel }) {
  const estado = estadoDeInvitacion(u);
  if (estado === 'estrenada') {
    return (
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
        {ultimoAccesoLegible(u.ultimoAcceso)}
      </Typography>
    );
  }
  if (!u.activo) {
    return (
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
        Nunca ha entrado
      </Typography>
    );
  }
  const desde = u.invitadoEn ? `Última invitación: ${fechaCorta(u.invitadoEn)}.` : 'Nunca se le ha mandado una invitación.';
  const etiqueta =
    estado === 'vigente' ? 'Invitación vigente' : estado === 'vencida' ? 'Invitación vencida' : 'Sin invitar';
  return (
    <Stack spacing={0.25} alignItems="flex-start">
      <Tooltip title={desde}>
        <Chip
          size="small"
          variant="outlined"
          color={estado === 'vigente' ? 'info' : estado === 'vencida' ? 'warning' : 'default'}
          label={etiqueta}
        />
      </Tooltip>
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
        Sin estrenar
      </Typography>
    </Stack>
  );
}
