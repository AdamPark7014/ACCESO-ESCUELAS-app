'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { api, sesion, type UsuarioSesion } from '../lib/api';
import { EstadoError } from './ui/estado-error';
import { SoloLector } from './ui/solo-lector';
import { Marca } from './marca';

const Ctx = React.createContext<UsuarioSesion | null>(null);

/** `const usuario = useUsuario()` en cualquier pantalla protegida. */
export const useUsuario = () => React.useContext(Ctx);

/**
 * Puerta de entrada del panel. Mientras no haya sesión válida no se renderiza
 * nada de adentro, así ninguna pantalla tiene que acordarse de comprobarlo.
 *
 * ── Dos cosas que aquí estaban mal ──
 *
 * 1. **Las credenciales demo estaban impresas en el formulario.** «Demo tutor:
 *    tutor@acceso-escuelas.mx / CambiaEstaPassword.2026», visible para
 *    cualquiera que abriera la URL. En una demo con un colegio delante eso es
 *    un despiste; en producción es una cuenta abierta. Fuera.
 *
 * 2. **Un 401 en mitad de la sesión dejaba la app muerta.** `pedir()` borra el
 *    token y lanza `NoAutenticado`, pero el guard ya había montado a los hijos
 *    y nadie volvía a mirar: quedaba un `Alert` y botones que no hacían nada,
 *    y el usuario tenía que recargar a mano sin saber por qué.
 *
 *    Se resuelve vigilando el token en vez de tocando `pedir()` —que es de
 *    todas las pantallas y no solo mío—. Si el token desaparece mientras hay
 *    sesión montada, es que algo se comió un 401, y se vuelve al login solo.
 *    El evento `storage` cubre además el cerrar sesión en otra pestaña.
 */
export function SesionGuard({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = React.useState<UsuarioSesion | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);
  const [enviando, setEnviando] = React.useState(false);

  React.useEffect(() => {
    // «Entrar con un clic» desde la consola central: /soporte#token=… se canjea
    // una vez por una sesión anclada a esa escuela y se limpia el enlace.
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (window.location.pathname === '/soporte' && token) {
      window.history.replaceState(null, '', '/soporte');
      api
        .canjearSoporte(token)
        .then(() => window.location.replace('/'))
        .catch((e) => {
          setError(e);
          setCargando(false);
        });
      return;
    }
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

  // Vigilancia del token. Dos segundos es suficiente: el usuario todavía está
  // mirando la pantalla donde le rebotó la petición cuando aparece el login.
  React.useEffect(() => {
    if (!usuario) return;

    const caducó = () => {
      if (sesion.token()) return;
      setUsuario(null);
      setError(new Error('Tu sesión expiró. Vuelve a entrar.'));
    };

    const reloj = window.setInterval(caducó, 2000);
    window.addEventListener('storage', caducó);
    // Al volver a la pestaña se comprueba de inmediato, sin esperar al reloj.
    window.addEventListener('focus', caducó);
    return () => {
      window.clearInterval(reloj);
      window.removeEventListener('storage', caducó);
      window.removeEventListener('focus', caducó);
    };
  }, [usuario]);

  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setEnviando(true);
    setError(null);
    try {
      setUsuario(await api.login(String(datos.get('email')), String(datos.get('password'))));
    } catch (err) {
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  if (cargando) {
    return (
      <Box
        sx={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', p: 4 }}
        role="status"
      >
        <Marca tamano={48} />
        {/* Texto de verdad, no un `aria-label`. Un nombre accesible en una
            región viva no es su CONTENIDO: la mayoría de los lectores anuncian
            lo que hay dentro de la región, y esta solo tenía un logotipo. Con
            `aria-label` a secas, la espera del arranque era silencio. */}
        <SoloLector>Comprobando la sesión…</SoloLector>
      </Box>
    );
  }

  if (!usuario) {
    return (
      <Box
        component="main"
        sx={{
          display: 'grid',
          placeItems: 'center',
          minHeight: '100dvh',
          p: { xs: 2, sm: 4 },
          // Un degradado muy leve de la marca: la pantalla de entrada es lo
          // primero que ve el colegio y una caja gris sobre gris no dice nada.
          background:
            'radial-gradient(120% 80% at 50% -10%, var(--ae-primario-fondo), var(--ae-fondo) 60%)',
        }}
      >
        <Card sx={{ maxWidth: 420, width: '100%' }}>
          <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
            <Stack spacing={3}>
              <Stack spacing={1.5} alignItems="flex-start">
                <Marca tamano={44} conNombre />
                <Typography variant="h3" component="h1">
                  Entrar al panel
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Control de acceso, asistencia y aula del colegio. Usa el correo con el
                  que te dieron de alta.
                </Typography>
              </Stack>

              <form onSubmit={entrar} noValidate>
                <Stack spacing={2}>
                  {error != null && <EstadoError error={error} />}
                  <TextField
                    name="email"
                    label="Correo"
                    type="email"
                    autoComplete="username"
                    required
                    autoFocus
                  />
                  <TextField
                    name="password"
                    label="Contraseña"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    disabled={enviando}
                    startIcon={<LockOutlinedIcon />}
                  >
                    {enviando ? 'Entrando…' : 'Entrar'}
                  </Button>
                </Stack>
              </form>

              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                ¿No tienes acceso? Lo da administración del colegio. Nadie de soporte te
                pedirá nunca tu contraseña.
              </Typography>
            </Stack>
          </CardContent>
        </Card>
      </Box>
    );
  }

  return <Ctx.Provider value={usuario}>{children}</Ctx.Provider>;
}
