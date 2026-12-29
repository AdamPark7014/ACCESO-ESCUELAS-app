'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Box, Button, Stack, TextField } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { api, RequiereDosPasos, sesion, type UsuarioSesion } from '../lib/api';
import { desafio } from '../lib/dos-pasos';
import { RUTA_ALTA_DOS_PASOS, esRutaPublica } from '../lib/rutas-publicas';
import { EntradaPublica } from './entrada-publica';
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
  const ruta = usePathname();
  const router = useRouter();
  // `/bienvenida`, `/olvide`, `/restablecer` y `/verificar` las abre quien NO tiene sesión (o la tiene de otra
  // persona): no se le pregunta quién es ni se le pinta el menú del panel.
  const publica = esRutaPublica(ruta);
  // El colegio exige la verificación en dos pasos y esta cuenta no la tiene: la API cierra todo lo demás (403), así
  // que aquí se lleva al alta guiada en vez de dejar pantallas que no abren.
  const debeActivar = Boolean(usuario?.debeActivar2fa) && ruta !== RUTA_ALTA_DOS_PASOS;

  React.useEffect(() => {
    if (debeActivar) router.replace(RUTA_ALTA_DOS_PASOS);
  }, [debeActivar, router]);

  React.useEffect(() => {
    if (publica) return;
    // Volvió de una pantalla pública a una privada: hay que comprobar la sesión otra vez.
    setCargando(true);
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
  }, [publica]);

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
      const quien = await api.login(String(datos.get('email')), String(datos.get('password')));
      // El alcance de la dirección y el nivel del alumno solo llegan en `/auth/yo`. Sin ellos, hasta recargar, la
      // dirección de un nivel veía Colegiaturas y un «No tienes permiso para esto» en su Panel (28-12-2026).
      setUsuario({ ...quien, ...(await api.yo().catch(() => null)) });
    } catch (err) {
      if (err instanceof RequiereDosPasos) {
        // Correo y contraseña bien: falta el código de la aplicación. El desafío (5 minutos) no abre sesión por sí solo.
        desafio.guardar(err.desafio, `${window.location.pathname}${window.location.search}`);
        router.replace('/verificar');
      } else {
        setError(err);
      }
    } finally {
      setEnviando(false);
    }
  }

  if (publica) return <>{children}</>;

  if (cargando || debeActivar) {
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
        <SoloLector>{debeActivar ? 'Te llevamos a activar la verificación en dos pasos…' : 'Comprobando la sesión…'}</SoloLector>
      </Box>
    );
  }

  if (!usuario) {
    return (
      <EntradaPublica
        titulo="Entrar al panel"
        descripcion="Entradas, salidas y pagos del colegio. Usa el correo con el que te dieron de alta."
        pie="¿No tienes acceso? Lo da administración del colegio. Nadie de soporte te pedirá nunca tu contraseña."
      >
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
              disabled={enviando}
              startIcon={<LockOutlinedIcon />}
            >
              {enviando ? 'Entrando…' : 'Entrar'}
            </Button>
            {/* Recuperar o estrenar la contraseña es autoservicio: sin esto, quien la olvida
                tenía que pedir que un administrador le tecleara otra. */}
            <Button component={Link} href="/olvide" size="small" sx={{ alignSelf: 'flex-start' }}>
              ¿Olvidaste tu contraseña?
            </Button>
          </Stack>
        </form>
      </EntradaPublica>
    );
  }

  return <Ctx.Provider value={usuario}>{children}</Ctx.Provider>;
}
