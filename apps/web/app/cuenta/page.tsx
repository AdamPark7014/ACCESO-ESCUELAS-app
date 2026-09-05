'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import { api, normalizarError } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';
import { EstadoError, Iniciales, Pagina, Seccion, useAviso } from '../../components/ui';

/**
 * MI CUENTA — P1-PANEL.
 *
 * Esta pantalla existe porque el formulario de cambio de contraseña vivía
 * incrustado en la portada, debajo de los botones para abrir puertas. Eso
 * tenía dos problemas y ninguno era estético:
 *
 *  1. **Ruido en la pantalla que más se mira.** La portada es lo que ve un
 *     director al entrar y lo que se enseña en una demo. Un campo de
 *     contraseña ahí compite por la atención con las alertas de seguridad, y
 *     las alertas pierden.
 *  2. **No era donde nadie lo iba a buscar.** Cambiar la contraseña es una
 *     tarea de cuenta, y las tareas de cuenta se buscan en el avatar de
 *     arriba a la derecha. Nadie vuelve a la portada para eso.
 *
 * Se llega desde el menú del avatar del chasis («Mi cuenta»), que es donde se
 * busca, y también desde el pie de la portada. Antes solo se llegaba tecleando
 * la URL: la pantalla estaba escrita y no colgaba de ningún menú.
 *
 * Aquí NO se restablece la contraseña de otra persona: eso es
 * `/usuarios` y lo hace un ADMIN. Aquí solo la propia, y exigiendo la actual.
 */

/**
 * El error de este formulario, traducido a lo que de verdad pasó.
 *
 * `UsuariosService.cambiarPasswordPropia` lanza un `ForbiddenException('La
 * contraseña actual no coincide')`. Eso viaja como
 * `{ statusCode: 403, error: 'Forbidden', message: 'La contraseña actual…' }`.
 *
 * `pedir()` ya se queda con `message` antes que con `error` (`lib/api.ts:63`),
 * así que el texto bueno llega. Pero el normalizador clasifica por **código**,
 * y un 403 sigue siendo `causa: 'permiso'` → «No tienes permiso para esto».
 * Que aquí es falso: permiso sí hay, lo que falla es la contraseña.
 *
 * Por eso esta pantalla no delega en el normalizador: en ESTA ruta un 403 solo
 * puede significar una cosa, y decirla en concreto vale más que repetir el
 * texto del servidor. Lo que sigue no es un parche a un fallo de `pedir()`
 * — ese ya está cerrado — sino saber más que el caso general.
 */
function ErrorDelCambio({ error }: { error: unknown }) {
  const e = normalizarError(error);
  if (e.causa !== 'permiso') return <EstadoError error={error} />;
  return (
    <Alert severity="warning" role="alert">
      <AlertTitle>La contraseña actual no coincide</AlertTitle>
      Escríbela otra vez. Si no la recuerdas, administración del colegio puede
      restablecerla desde Usuarios.
    </Alert>
  );
}

/** El rol en cristiano. En pantalla no se escribe `RECEPCION` en versalitas. */
const NOMBRE_DEL_ROL: Record<string, string> = {
  SUPER_ADMIN: 'Superadministración de la plataforma',
  ADMIN: 'Administración del colegio',
  DIRECTOR: 'Dirección',
  DOCENTE: 'Docente',
  TUTOR: 'Tutor o tutora',
  OPERADOR: 'Operación de acceso',
  RECEPCION: 'Recepción',
};

/** Lo exige `CambiarPasswordDto` en la API: `@MinLength(10)`. */
const MINIMO = 10;

export default function MiCuenta() {
  const usuario = useUsuario();
  const aviso = useAviso();

  const [actual, setActual] = React.useState('');
  const [nueva, setNueva] = React.useState('');
  const [repetida, setRepetida] = React.useState('');
  const [verClaves, setVerClaves] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [tocado, setTocado] = React.useState(false);

  const nombre = usuario?.nombre?.trim() || usuario?.email || 'Tu cuenta';
  const cortaDeMas = nueva.length > 0 && nueva.length < MINIMO;
  const noCoinciden = repetida.length > 0 && repetida !== nueva;
  // La API rechaza repetir la actual con un 400; comprobarlo aquí ahorra el
  // viaje y, sobre todo, el mensaje de error para algo que ya se sabía.
  const esLaMisma = nueva.length > 0 && nueva === actual;
  const listo = actual.length > 0 && nueva.length >= MINIMO && repetida === nueva && !esLaMisma;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (!listo) return;
    setEnviando(true);
    setError(null);
    try {
      await api.cambiarPassword(actual, nueva);
      setActual('');
      setNueva('');
      setRepetida('');
      setTocado(false);
      aviso.exito('Tu contraseña quedó cambiada. La sesión sigue abierta.');
    } catch (err) {
      // En línea, no en un aviso efímero: «la contraseña actual no coincide»
      // hay que poder releerlo mientras se vuelve a teclear.
      setError(err);
    } finally {
      setEnviando(false);
    }
  }

  const ojo = (
    <InputAdornment position="end">
      <IconButton
        onClick={() => setVerClaves((v) => !v)}
        edge="end"
        aria-label={verClaves ? 'Ocultar las contraseñas' : 'Mostrar las contraseñas'}
        size="small"
      >
        {verClaves ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
      </IconButton>
    </InputAdornment>
  );

  return (
    <Pagina
      titulo="Mi cuenta"
      descripcion="Quién eres en el sistema y cómo cambiar tu contraseña. Los permisos los da administración del colegio; desde aquí no se cambian."
    >
      <Card>
        <CardContent>
          <Stack direction="row" spacing={2} alignItems="center">
            <Iniciales nombre={nombre} tamano={56} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="p" noWrap>
                {nombre}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }} noWrap>
                {usuario?.email}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                {usuario?.rol ? (NOMBRE_DEL_ROL[usuario.rol] ?? usuario.rol) : '—'}
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Seccion
        titulo="Cambiar mi contraseña"
        descripcion={`Hay que escribir la actual para probar que eres tú. La nueva necesita al menos ${MINIMO} caracteres.`}
      >
        <Card component="form" onSubmit={guardar}>
          <CardContent>
            {/* `maxWidth` en ch: un campo de contraseña de 900 px de ancho no
                ayuda a nadie y en escritorio queda ridículo. */}
            <Stack spacing={2} sx={{ maxWidth: '46ch' }}>
              {error != null && <ErrorDelCambio error={error} />}

              {/* El campo de usuario oculto es lo que necesita el gestor de
                  contraseñas del navegador para saber QUÉ cuenta está
                  actualizando. Sin él ofrece guardar una entrada suelta. */}
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={usuario?.email ?? ''}
                readOnly
                hidden
              />

              <TextField
                label="Contraseña actual"
                type={verClaves ? 'text' : 'password'}
                autoComplete="current-password"
                value={actual}
                onChange={(e) => setActual(e.target.value)}
                required
                InputProps={{ endAdornment: ojo }}
              />

              <TextField
                label="Contraseña nueva"
                type={verClaves ? 'text' : 'password'}
                autoComplete="new-password"
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                onBlur={() => setTocado(true)}
                required
                error={tocado && (cortaDeMas || esLaMisma)}
                helperText={
                  esLaMisma && tocado
                    ? 'Tiene que ser distinta de la actual.'
                    : cortaDeMas && tocado
                      ? `Faltan ${MINIMO - nueva.length} caracteres.`
                      : `Mínimo ${MINIMO} caracteres. Una frase que recuerdes es mejor que ocho símbolos que no.`
                }
                InputProps={{ endAdornment: ojo }}
              />

              <TextField
                label="Repite la nueva"
                type={verClaves ? 'text' : 'password'}
                autoComplete="new-password"
                value={repetida}
                onChange={(e) => setRepetida(e.target.value)}
                required
                error={noCoinciden}
                helperText={noCoinciden ? 'Las dos no coinciden.' : ' '}
                InputProps={{ endAdornment: ojo }}
              />

              <Divider />

              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button
                  type="submit"
                  variant="contained"
                  startIcon={<KeyIcon />}
                  disabled={enviando || !listo}
                >
                  {enviando ? 'Guardando…' : 'Cambiar la contraseña'}
                </Button>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  Nadie de soporte te pedirá nunca tu contraseña.
                </Typography>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      </Seccion>
    </Pagina>
  );
}
