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
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ToggleButton,
  ToggleButtonGroup,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/KeyOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import CheckIcon from '@mui/icons-material/CheckCircle';
import PendienteIcon from '@mui/icons-material/RadioButtonUncheckedOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import VerifiedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { api, normalizarError, sesion } from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';
import { TarjetaDosPasos } from '../../components/dos-pasos/tarjeta-dos-pasos';
import {
  EstadoError,
  Iniciales,
  Pagina,
  Seccion,
  useAviso,
  useConfirmar,
  useDensidad,
  usePermisos,
  type Permisos,
} from '../../components/ui';
import type { Densidad } from '../../components/tema';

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

/**
 * Lo que puede hacer cada rol, en frases. Sale de las mismas capacidades que
 * deciden el menú (`ui/permisos.ts`), así que no puede prometer una pantalla
 * que luego conteste 403. Antes la pantalla decía «los permisos los da
 * administración» y nada más: quien entraba a preguntarse por qué no veía
 * Cobranza se quedaba sin respuesta.
 */
const CAPACIDADES: Array<{ ve: (p: Permisos) => boolean; texto: string }> = [
  { ve: (p) => p.esTutor, texto: 'Ver la asistencia, las boletas y los pagos de tus hijos' },
  { ve: (p) => p.puedeJustificarAusencia && p.esTutor, texto: 'Avisar una ausencia y mandar justificantes' },
  { ve: (p) => p.puedeOperarCaseta, texto: 'Operar la caseta de entrada' },
  { ve: (p) => p.puedeAbrirPuertas, texto: 'Abrir puertas a distancia (queda en la bitácora)' },
  { ve: (p) => p.puedeConfigurarPuertas, texto: 'Configurar puertas y lectores' },
  { ve: (p) => p.puedeGestionarAlumnos, texto: 'Dar de alta alumnos y gestionar su consentimiento' },
  { ve: (p) => p.puedeGestionarFamilias, texto: 'Gestionar familias y su acceso al portal' },
  { ve: (p) => p.puedeDarClase, texto: 'Pasar lista, dejar tareas y capturar calificaciones' },
  { ve: (p) => p.puedePublicarBoletas, texto: 'Publicar boletas' },
  { ve: (p) => p.puedeCobrar, texto: 'Emitir cargos y registrar cobros' },
  { ve: (p) => p.puedeGestionarVisitas, texto: 'Registrar visitas y sus pases' },
  { ve: (p) => p.puedeResolverArco, texto: 'Resolver solicitudes de privacidad (ARCO)' },
  { ve: (p) => p.puedeGestionarUsuarios, texto: 'Crear cuentas y restablecer contraseñas' },
  { ve: (p) => p.puedeVerBitacora, texto: 'Consultar la bitácora de auditoría' },
];

const DENSIDADES: Array<{ v: Densidad; etiqueta: string; ayuda: string }> = [
  { v: 'comoda', etiqueta: 'Cómoda', ayuda: 'Letra grande, para leer de pie en la caseta.' },
  { v: 'media', etiqueta: 'Media', ayuda: 'Más datos por pantalla, para el escritorio.' },
  { v: 'tactil', etiqueta: 'Táctil', ayuda: 'Botones de 44 px, para usar con el dedo.' },
];

/** Una línea del control de la contraseña nueva: se cumple o no, con palabras. */
function Requisito({ cumple, children }: { cumple: boolean; children: React.ReactNode }) {
  return (
    <ListItem disableGutters disablePadding sx={{ py: 0.25 }}>
      <ListItemIcon sx={{ minWidth: 28, color: cumple ? 'var(--ae-exito)' : 'var(--ae-texto-tenue)' }}>
        {cumple ? <CheckIcon fontSize="small" /> : <PendienteIcon fontSize="small" />}
      </ListItemIcon>
      <ListItemText
        primary={children}
        // El estado se dice también con texto, no solo con color e icono.
        secondary={cumple ? 'cumple' : 'falta'}
        primaryTypographyProps={{ variant: 'body2', component: 'span' }}
        secondaryTypographyProps={{ component: 'span', sx: { ml: 0.75, fontSize: 'var(--ae-texto-2xs)' } }}
        sx={{ display: 'flex', alignItems: 'baseline', m: 0 }}
      />
    </ListItem>
  );
}

export default function MiCuenta() {
  const usuario = useUsuario();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const permisos = usePermisos();
  const { densidad, cambiar: cambiarDensidad } = useDensidad();
  const capacidades = CAPACIDADES.filter((c) => c.ve(permisos));

  async function salir() {
    const r = await confirmar({
      titulo: '¿Cerrar la sesión?',
      descripcion: 'Vas a volver a la pantalla de entrada. Lo que no hayas guardado en otra pestaña se pierde.',
      textoConfirmar: 'Cerrar sesión',
    });
    if (!r.confirmado) return;
    sesion.cerrar();
    window.location.href = '/';
  }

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
      aviso.exito('Tu contraseña quedó cambiada. Esta sesión sigue abierta; las demás se cerraron.');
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
      descripcion="Quién eres en el sistema, qué puedes hacer y cómo cambiar tu contraseña. Los permisos los da administración del colegio; desde aquí no se cambian."
    >
      {/* Dos columnas en escritorio: quién eres a la izquierda, lo que se
          cambia a la derecha. En el teléfono, una debajo de otra. Antes el
          formulario ocupaba 46 caracteres en una tarjeta de 1200 px. */}
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          alignItems: 'start',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 5fr) minmax(0, 7fr)' },
        }}
      >
        <Stack spacing={3}>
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

              {capacidades.length > 0 && (
                <>
                  <Divider sx={{ my: 2 }} />
                  <Typography variant="overline" component="h2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Lo que puedes hacer
                  </Typography>
                  <List dense disablePadding>
                    {capacidades.map((c) => (
                      <ListItem key={c.texto} disableGutters disablePadding sx={{ py: 0.25 }}>
                        <ListItemIcon sx={{ minWidth: 28, color: 'var(--ae-primario-texto)' }}>
                          <VerifiedIcon fontSize="small" />
                        </ListItemIcon>
                        <ListItemText primary={c.texto} primaryTypographyProps={{ variant: 'body2' }} />
                      </ListItem>
                    ))}
                  </List>
                </>
              )}
            </CardContent>
          </Card>

          <Seccion
            titulo="Tamaño de la interfaz"
            descripcion="Se guarda en este navegador. También se cambia desde el menú de tu avatar."
          >
            <Card>
              <CardContent>
                <ToggleButtonGroup
                  exclusive
                  fullWidth
                  value={densidad}
                  onChange={(_, v: Densidad | null) => v && cambiarDensidad(v)}
                  aria-label="Tamaño de la interfaz"
                  size="small"
                >
                  {DENSIDADES.map((d) => (
                    <ToggleButton key={d.v} value={d.v} sx={{ textTransform: 'none', fontWeight: 600 }}>
                      {d.etiqueta}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'var(--ae-texto-suave)' }}>
                  {DENSIDADES.find((d) => d.v === densidad)?.ayuda}
                </Typography>
              </CardContent>
            </Card>
          </Seccion>

          <Seccion titulo="Sesión">
            <Card>
              <CardContent>
                <Stack spacing={1.5} alignItems="flex-start">
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Si usas una computadora compartida —la de recepción, la de la caseta—, cierra
                    la sesión al terminar.
                  </Typography>
                  <Button variant="outlined" color="inherit" startIcon={<LogoutIcon />} onClick={() => void salir()}>
                    Cerrar sesión
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Seccion>
        </Stack>

        <Stack spacing={3}>
        <Box id="contrasena" sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto) + 16px)' }}>
          <Seccion
            titulo="Cambiar mi contraseña"
            descripcion={`Hay que escribir la actual para probar que eres tú. La nueva necesita al menos ${MINIMO} caracteres.`}
          >
            <Card component="form" onSubmit={guardar}>
              <CardContent>
                {/* `maxWidth` en ch: un campo de contraseña de 900 px de ancho no
                    ayuda a nadie y en escritorio queda ridículo. */}
                <Stack spacing={2}>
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

                  {/* El mismo criterio que habilita el botón, dicho en voz alta.
                      Antes el botón se quedaba gris sin decir qué faltaba. */}
                  <List dense disablePadding aria-label="Requisitos de la contraseña nueva">
                    <Requisito cumple={nueva.length >= MINIMO}>Al menos {MINIMO} caracteres</Requisito>
                    <Requisito cumple={nueva.length > 0 && !esLaMisma}>Distinta de la actual</Requisito>
                    <Requisito cumple={repetida.length > 0 && repetida === nueva}>Las dos coinciden</Requisito>
                  </List>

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
        </Box>

        <Box id="dos-pasos" sx={{ scrollMarginTop: 'calc(var(--ae-barra-alto) + 16px)' }}>
          <TarjetaDosPasos />
        </Box>
        </Stack>
      </Box>
    </Pagina>
  );
}
