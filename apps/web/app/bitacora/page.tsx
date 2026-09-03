'use client';

import * as React from 'react';
import {
  Alert,
  Chip,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { api, type EntradaBitacora } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

/** Rojo lo que falló, ámbar lo sensible, gris lo normal. */
function colorDe(e: EntradaBitacora): 'default' | 'error' | 'warning' | 'success' {
  if (!e.exito) return 'error';
  if (e.accion.startsWith('accesos.') || e.accion.startsWith('usuarios.')) return 'warning';
  return 'default';
}

export default function Bitacora() {
  const usuario = useUsuario();
  const [entradas, setEntradas] = React.useState<EntradaBitacora[]>([]);
  const [soloFallos, setSoloFallos] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    api
      .bitacora(soloFallos)
      .then((r) => setEntradas(r.lista))
      .catch((e) => setError(e.message));
  }, [soloFallos]);

  if (usuario && usuario.rol !== 'ADMIN' && usuario.rol !== 'SUPER_ADMIN') {
    return <Alert severity="warning">La bitácora es solo para administradores.</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="h4">Bitácora</Typography>
        <FormControlLabel
          control={
            <Switch checked={soloFallos} onChange={(e) => setSoloFallos(e.target.checked)} />
          }
          label="Solo fallos"
        />
      </Stack>

      <Alert severity="info">
        Quién hizo qué desde el panel. Hikvision registra que la puerta se abrió; esto registra
        quién la abrió.
      </Alert>

      {error && <Alert severity="error">{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Cuándo</TableCell>
              <TableCell>Acción</TableCell>
              <TableCell>Quién</TableCell>
              <TableCell align="right">Código</TableCell>
              <TableCell>Origen</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {entradas.length === 0 && (
              <TableRow>
                <TableCell colSpan={5}>
                  <Typography variant="body2" color="text.secondary">
                    Sin movimientos todavía.
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {entradas.map((e) => (
              <TableRow key={e.id} hover>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {new Date(e.ocurrioEn).toLocaleString('es-MX')}
                </TableCell>
                <TableCell>
                  <Tooltip title={`${e.metodo} ${e.ruta}`}>
                    <Chip size="small" color={colorDe(e)} label={e.accion} />
                  </Tooltip>
                </TableCell>
                <TableCell>
                  {e.usuarioEmail ?? <em>anónimo</em>}
                  {e.usuarioRol && (
                    <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                      {e.usuarioRol}
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">{e.codigo}</TableCell>
                <TableCell>
                  <Typography variant="caption" color="text.secondary">
                    {e.ip ?? '—'}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
