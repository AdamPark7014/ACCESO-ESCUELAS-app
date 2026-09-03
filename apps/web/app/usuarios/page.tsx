'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { api, type Rol, type UsuarioPanel } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';

const ROLES: Rol[] = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'OPERADOR', 'RECEPCION'];

export default function Usuarios() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? '';
  const [lista, setLista] = React.useState<UsuarioPanel[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [abierto, setAbierto] = React.useState(false);
  const [guardando, setGuardando] = React.useState(false);

  const recargar = React.useCallback(() => {
    if (!tenantId) return;
    api.usuarios
      .listar(tenantId)
      .then(setLista)
      .catch((e) => setError(e.message));
  }, [tenantId]);

  React.useEffect(recargar, [recargar]);

  /** El servidor manda; esto solo evita ofrecer botones que darían 400. */
  const esOtro = (u: UsuarioPanel) => u.id !== yo?.id;

  async function ejecutar(accion: () => Promise<unknown>) {
    setError(null);
    try {
      await accion();
      recargar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function crear(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setGuardando(true);
    try {
      await api.usuarios.crear(tenantId, {
        email: String(d.get('email')),
        nombre: String(d.get('nombre')),
        password: String(d.get('password')),
        rol: String(d.get('rol')) as Rol,
      });
      setAbierto(false);
      setError(null);
      recargar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGuardando(false);
    }
  }

  if (yo && yo.rol !== 'ADMIN' && yo.rol !== 'SUPER_ADMIN') {
    return <Alert severity="warning">Solo un administrador gestiona usuarios.</Alert>;
  }

  return (
    <Stack spacing={3}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="h4">Usuarios</Typography>
        <Button variant="contained" onClick={() => setAbierto(true)}>
          Nuevo usuario
        </Button>
      </Stack>

      <Alert severity="info">
        Usuarios del panel, no de Hikvision. Se desactivan en vez de borrarse para que la
        bitácora no quede con huecos, y desactivar a alguien lo saca en su siguiente petición.
      </Alert>

      {error && <Alert severity="error">{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Nombre</TableCell>
              <TableCell>Correo</TableCell>
              <TableCell>Rol</TableCell>
              <TableCell>Último acceso</TableCell>
              <TableCell align="center">Activo</TableCell>
              <TableCell align="right">Contraseña</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lista.map((u) => (
              <TableRow key={u.id} hover sx={{ opacity: u.activo ? 1 : 0.5 }}>
                <TableCell>
                  {u.nombre}
                  {!esOtro(u) && <Chip size="small" label="tú" sx={{ ml: 1 }} />}
                </TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  <TextField
                    select
                    size="small"
                    value={u.rol}
                    disabled={!esOtro(u)}
                    onChange={(e) =>
                      ejecutar(() =>
                        api.usuarios.actualizar(tenantId, u.id, { rol: e.target.value as Rol }),
                      )
                    }
                    sx={{ minWidth: 130 }}
                  >
                    {ROLES.map((r) => (
                      <MenuItem key={r} value={r}>
                        {r}
                      </MenuItem>
                    ))}
                  </TextField>
                </TableCell>
                <TableCell>
                  <Typography variant="caption" color="text.secondary">
                    {u.ultimoAcceso ? new Date(u.ultimoAcceso).toLocaleString('es-MX') : 'nunca'}
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  <Switch
                    checked={u.activo}
                    disabled={!esOtro(u)}
                    onChange={(e) =>
                      ejecutar(() =>
                        api.usuarios.actualizar(tenantId, u.id, { activo: e.target.checked }),
                      )
                    }
                  />
                </TableCell>
                <TableCell align="right">
                  <Button
                    size="small"
                    onClick={() => {
                      const nueva = window.prompt('Nueva contraseña (mínimo 10 caracteres)');
                      if (nueva) {
                        ejecutar(() => api.usuarios.restablecerPassword(tenantId, u.id, nueva));
                      }
                    }}
                  >
                    Restablecer
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={abierto} onClose={() => setAbierto(false)} fullWidth maxWidth="xs">
        <form onSubmit={crear}>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField name="nombre" label="Nombre" required fullWidth />
              <TextField name="email" label="Correo" type="email" required fullWidth />
              <TextField
                name="password"
                label="Contraseña"
                type="password"
                required
                fullWidth
                helperText="Mínimo 10 caracteres"
              />
              <TextField select name="rol" label="Rol" defaultValue="OPERADOR" fullWidth>
                {ROLES.map((r) => (
                  <MenuItem key={r} value={r}>
                    {r}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setAbierto(false)}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={guardando}>
              {guardando ? 'Creando…' : 'Crear'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Stack>
  );
}
