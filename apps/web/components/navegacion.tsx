'use client';

import { AppBar, Toolbar, Typography, Button, Box, Chip } from '@mui/material';
import Link from 'next/link';
import { sesion } from '../lib/api';
import { useUsuario } from './sesion-guard';

type Enlace = { href: string; label: string };

const ENLACES_STAFF: Enlace[] = [
  { href: '/', label: 'Panel' },
  { href: '/alumnos', label: 'Alumnos' },
  { href: '/familias', label: 'Familias' },
  { href: '/acceso', label: 'Acceso' },
  { href: '/asistencia', label: 'Asistencia' },
  { href: '/aula', label: 'Aula' },
  { href: '/calendario', label: 'Calendario' },
  { href: '/visitas', label: 'Visitas' },
  { href: '/boletas', label: 'Boletas' },
  { href: '/cobranza', label: 'Cobranza' },
];

const ENLACES_TUTOR: Enlace[] = [
  { href: '/familia', label: 'Familia' },
  { href: '/asistencia', label: 'Asistencia' },
  { href: '/aula', label: 'Aula' },
  { href: '/calendario', label: 'Calendario' },
  { href: '/boletas', label: 'Boletas' },
  { href: '/cobranza', label: 'Cobranza' },
];

export function Navegacion() {
  const usuario = useUsuario();
  const esTutor = usuario?.rol === 'TUTOR';
  const veVisitas =
    usuario?.rol === 'ADMIN' ||
    usuario?.rol === 'OPERADOR' ||
    usuario?.rol === 'RECEPCION' ||
    usuario?.rol === 'SUPER_ADMIN';
  const enlacesBase = esTutor ? ENLACES_TUTOR : ENLACES_STAFF;
  const enlaces = esTutor
    ? enlacesBase
    : enlacesBase.filter((e) => (e.href === '/visitas' ? veVisitas : true));
  // API: Usuarios y bitácora son @Roles('ADMIN'); SUPER_ADMIN pasa; DIRECTOR no.
  const veUsuarios =
    usuario?.rol === 'ADMIN' || usuario?.rol === 'SUPER_ADMIN';
  const veBitacora =
    usuario?.rol === 'ADMIN' || usuario?.rol === 'SUPER_ADMIN';
  const vePrivacidad =
    esTutor ||
    usuario?.rol === 'ADMIN' ||
    usuario?.rol === 'DIRECTOR' ||
    usuario?.rol === 'SUPER_ADMIN';
  const veOnboarding =
    usuario?.rol === 'ADMIN' ||
    usuario?.rol === 'DIRECTOR' ||
    usuario?.rol === 'SUPER_ADMIN';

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
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {enlaces.map((e) => (
            <Button key={e.href} color="inherit" component={Link} href={e.href}>
              {e.label}
            </Button>
          ))}
          {esTutor && (
            <Button color="inherit" component={Link} href="/familia/avisos">
              Avisos
            </Button>
          )}
          {veOnboarding && (
            <Button color="inherit" component={Link} href="/onboarding">
              Onboarding
            </Button>
          )}
          {vePrivacidad && (
            <Button color="inherit" component={Link} href="/privacidad">
              Privacidad
            </Button>
          )}
          {veUsuarios && (
            <Button color="inherit" component={Link} href="/usuarios">
              Usuarios
            </Button>
          )}
          {veBitacora && (
            <Button color="inherit" component={Link} href="/bitacora">
              Bitácora
            </Button>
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
