'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api, sesion, type UsuarioSesion } from '../lib/api';

const Ctx = React.createContext<UsuarioSesion | null>(null);

/** `const usuario = useUsuario()` en cualquier pantalla protegida. */
export const useUsuario = () => React.useContext(Ctx);

/**
 * Puerta de entrada del panel. Mientras no haya sesión válida no se renderiza
 * nada de adentro — así ninguna pantalla tiene que acordarse de checar.
 */
export function SesionGuard({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = React.useState<UsuarioSesion | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  React.useEffect(() => {
    if (!sesion.token()) {
      setCargando(false);
      return;
    }
    api
      .yo()
      .then(setUsuario)
      .catch(() => sesion.cerrar())
      .finally(() => setCargando(false));
  }, []);

  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setEnviando(true);
    setError(null);
    try {
      setUsuario(await api.login(String(datos.get('email')), String(datos.get('password'))));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (cargando) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!usuario) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <Card variant="outlined" sx={{ maxWidth: 420, width: '100%' }}>
          <CardContent>
            <Typography variant="h5" sx={{ mb: 2 }}>
              Entrar
            </Typography>
            <form onSubmit={entrar}>
              <Stack spacing={2}>
                {error && <Alert severity="error">{error}</Alert>}
                <TextField name="email" label="Correo" type="email" required autoFocus fullWidth />
                <TextField
                  name="password"
                  label="Contraseña"
                  type="password"
                  required
                  fullWidth
                />
                <Typography variant="caption" color="text.secondary">
                  Demo tutor: tutor@acceso-escuelas.mx (misma contraseña del seed /
                  CambiaEstaPassword.2026).
                </Typography>
                <Button type="submit" variant="contained" disabled={enviando}>
                  {enviando ? 'Entrando…' : 'Entrar'}
                </Button>
              </Stack>
            </form>
          </CardContent>
        </Card>
      </Box>
    );
  }

  return <Ctx.Provider value={usuario}>{children}</Ctx.Provider>;
}
