'use client';

import { AppBar, Toolbar, Typography, Button, Box, Chip } from '@mui/material';
import Link from 'next/link';
import { sesion, type Rol } from '../lib/api';
import { useUsuario } from './sesion-guard';

type Enlace = { href: string; label: string };

/** Admin / director / docente / super: panel operativo completo. */
const ENLACES_STAFF_FULL: Enlace[] = [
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

/** OPERADOR: puertas/asistencia/visitas/cobro; sin Aula ni Calendario (API LMS). */
const ENLACES_OPERADOR: Enlace[] = [
  { href: '/', label: 'Panel' },
  { href: '/alumnos', label: 'Alumnos' },
  { href: '/familias', label: 'Familias' },
  { href: '/acceso', label: 'Acceso' },
  { href: '/asistencia', label: 'Asistencia' },
  { href: '/visitas', label: 'Visitas' },
  { href: '/boletas', label: 'Boletas' },
  { href: '/cobranza', label: 'Cobranza' },
];

/** RECEPCION: visitas + lectura familias; el resto de Escuela/LMS es 403. */
const ENLACES_RECEPCION: Enlace[] = [
  { href: '/', label: 'Panel' },
  { href: '/familias', label: 'Familias' },
  { href: '/visitas', label: 'Visitas' },
];

const ENLACES_TUTOR: Enlace[] = [
  { href: '/familia', label: 'Familia' },
  { href: '/asistencia', label: 'Asistencia' },
  { href: '/aula', label: 'Aula' },
  { href: '/calendario', label: 'Calendario' },
  { href: '/boletas', label: 'Boletas' },
  { href: '/cobranza', label: 'Cobranza' },
];

function enlacesPara(rol: Rol | undefined): Enlace[] {
  if (!rol) return [{ href: '/', label: 'Panel' }];
  if (rol === 'TUTOR') return ENLACES_TUTOR;
  if (rol === 'RECEPCION') return ENLACES_RECEPCION;
  if (rol === 'OPERADOR') return ENLACES_OPERADOR;
  return ENLACES_STAFF_FULL;
}

export function Navegacion() {
  const usuario = useUsuario();
  const esTutor = usuario?.rol === 'TUTOR';
  const enlaces = enlacesPara(usuario?.rol);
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
