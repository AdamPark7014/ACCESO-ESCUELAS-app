'use client';

import { AppBar, Toolbar, Typography, Button, Box, Chip } from '@mui/material';
import Link from 'next/link';
import { sesion } from '../lib/api';
import { useUsuario } from './sesion-guard';

export function Navegacion() {
  const usuario = useUsuario();

  function salir() {
    sesion.cerrar();
    window.location.reload();
  }

  return (
    <AppBar position="static" elevation={0}>
      <Toolbar>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          acceso-escuelas
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button color="inherit" component={Link} href="/">
            Panel
          </Button>
          <Button color="inherit" component={Link} href="/alumnos">
            Alumnos
          </Button>
          <Button color="inherit" component={Link} href="/asistencia">
            Asistencia
          </Button>
          <Button color="inherit" component={Link} href="/aula">
            Aula
          </Button>
          <Button color="inherit" component={Link} href="/visitas">
            Visitas
          </Button>
          {(usuario?.rol === 'ADMIN' || usuario?.rol === 'SUPER_ADMIN') && (
            <>
              <Button color="inherit" component={Link} href="/usuarios">
                Usuarios
              </Button>
              <Button color="inherit" component={Link} href="/bitacora">
                Bitácora
              </Button>
            </>
          )}
          {usuario && (
            <Chip
              size="small"
              color="default"
              label={`${usuario.email} · ${usuario.rol}`}
              sx={{ bgcolor: 'rgba(255,255,255,.18)', color: 'inherit' }}
            />
          )}
          <Button color="inherit" onClick={salir}>
            Salir
          </Button>
        </Box>
      </Toolbar>
    </AppBar>
  );
}
