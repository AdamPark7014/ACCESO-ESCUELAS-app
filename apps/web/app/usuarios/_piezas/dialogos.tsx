'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { Rol, UsuarioDelPanel } from '../../../lib/api';

import { CampoPassword, validarPassword } from './campo-password';
import { AlcanceDeDireccion } from './alcance-direccion';
import { ROL, ROLES_DEL_PANEL } from './roles';

/**
 * Los tres diálogos de la pantalla de usuarios.
 *
 * Cada uno es su propia confirmación: explica la consecuencia dentro y el
 * botón principal dice lo que va a pasar. Por eso ninguno abre encima otro
 * `useConfirmar()` — un modal sobre otro modal se lee peor y la gente lo cierra
 * sin leerlo. Las acciones de un solo clic de la tabla (activar/desactivar) sí
 * pasan por el diálogo de confirmación, porque ahí no hay dónde explicar nada.
 */

/* ── Alta ────────────────────────────────────────────────────────────────── */

export function DialogoAlta({
  abierto,
  guardando,
  puedeCrearSuper,
  onCerrar,
  onCrear,
}: {
  abierto: boolean;
  guardando: boolean;
  /** Solo un superadministrador puede crear a otro (`usuarios.service.ts`). */
  puedeCrearSuper: boolean;
  onCerrar: () => void;
  onCrear: (datos: { nombre: string; email: string; password: string; rol: Rol }) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [rol, setRol] = React.useState<Rol>('OPERADOR');
  const [password, setPassword] = React.useState('');
  const [repetida, setRepetida] = React.useState('');

  // Al cerrar se olvida todo: dejar una contraseña escrita en memoria para la
  // próxima alta es la forma de crear dos cuentas con la misma clave.
  React.useEffect(() => {
    if (!abierto) {
      setNombre('');
      setEmail('');
      setRol('OPERADOR');
      setPassword('');
      setRepetida('');
    }
  }, [abierto]);

  const opciones = puedeCrearSuper ? ([...ROLES_DEL_PANEL, 'SUPER_ADMIN'] as Rol[]) : ROLES_DEL_PANEL;
  const v = validarPassword(password, repetida, email);
  const listo = nombre.trim().length > 1 && email.includes('@') && v.valida;

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (listo) onCrear({ nombre: nombre.trim(), email: email.trim(), password, rol });
        }}
      >
        <DialogTitle>Nueva cuenta del panel</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              Una cuenta para alguien que trabaja en el plantel. Las cuentas de las familias no se
              crean aquí: salen del expediente del tutor, en Familias, porque sin él el portal no
              sabría qué hijos enseñar.
            </DialogContentText>

            <TextField
              label="Nombre y apellidos"
              required
              autoFocus
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              fullWidth
            />
            <TextField
              label="Correo"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              helperText="Es con lo que entra al panel. No se puede cambiar después desde aquí."
              fullWidth
            />
            <TextField
              select
              label="Qué va a poder hacer"
              value={rol}
              onChange={(e) => setRol(e.target.value as Rol)}
              helperText={ROL[rol].resumen}
              fullWidth
            >
              {opciones.map((r) => (
                <MenuItem key={r} value={r}>
                  {ROL[r].etiqueta}
                </MenuItem>
              ))}
            </TextField>

            <CampoPassword
              valor={password}
              repetida={repetida}
              correo={email}
              etiqueta="Contraseña temporal"
              onCambiar={(p, r) => {
                setPassword(p);
                setRepetida(r);
              }}
            />

            <Alert severity="info">
              Entrégasela en persona y pídele que la cambie desde su cuenta. El panel no manda
              correos de bienvenida.
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!listo || guardando}>
            {guardando ? 'Creando…' : 'Crear la cuenta'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── Editar ──────────────────────────────────────────────────────────────── */

export function DialogoEditar({
  usuario,
  tenantId,
  guardando,
  puedeCambiarRol,
  porQueNo,
  onCerrar,
  onGuardar,
}: {
  /** `null` con el diálogo cerrado. */
  usuario: UsuarioDelPanel | null;
  /** El plantel de la cuenta: de ahí salen el nivel o la carrera de una dirección. */
  tenantId: string | null;
  guardando: boolean;
  puedeCambiarRol: boolean;
  /** Por qué el rol está bloqueado, si lo está. */
  porQueNo: string | null;
  onCerrar: () => void;
  onGuardar: (cambios: { nombre?: string; rol?: Rol }) => void;
}) {
  const [nombre, setNombre] = React.useState('');
  const [rol, setRol] = React.useState<Rol>('OPERADOR');

  React.useEffect(() => {
    if (usuario) {
      setNombre(usuario.nombre);
      setRol(usuario.rol);
    }
  }, [usuario]);

  if (!usuario) return null;

  const cambioRol = rol !== usuario.rol;
  const cambioNombre = nombre.trim() !== usuario.nombre;
  const hayCambios = cambioRol || cambioNombre;

  // Un rol que el desplegable no ofrece (SUPER_ADMIN, TUTOR) tiene que seguir
  // apareciendo mientras sea el actual, o el campo se vería vacío.
  const opciones = ROLES_DEL_PANEL.includes(usuario.rol)
    ? ROLES_DEL_PANEL
    : [usuario.rol, ...ROLES_DEL_PANEL];

  return (
    <Dialog open onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGuardar({
            ...(cambioNombre ? { nombre: nombre.trim() } : {}),
            ...(cambioRol ? { rol } : {}),
          });
        }}
      >
        <DialogTitle>Cuenta de {usuario.nombre}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              {usuario.email}
            </Typography>

            <TextField
              label="Nombre y apellidos"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              fullWidth
              autoFocus
            />

            <TextField
              select
              label="Qué puede hacer"
              value={rol}
              disabled={!puedeCambiarRol}
              onChange={(e) => setRol(e.target.value as Rol)}
              helperText={puedeCambiarRol ? ROL[rol].resumen : porQueNo}
              fullWidth
            >
              {opciones.map((r) => (
                <MenuItem key={r} value={r}>
                  {ROL[r].etiqueta}
                </MenuItem>
              ))}
            </TextField>

            {usuario.rol === 'DIRECTOR' && tenantId ? (
              <AlcanceDeDireccion tenantId={tenantId} usuarioId={usuario.id} />
            ) : null}

            {cambioRol && (
              <Alert severity="warning">
                <AlertTitle>El cambio de rol es inmediato</AlertTitle>
                Pasa de <strong>{ROL[usuario.rol].etiqueta}</strong> a{' '}
                <strong>{ROL[rol].etiqueta}</strong>. Surte efecto en su siguiente petición, sin
                que tenga que volver a entrar: si está mirando una pantalla que deja de
                corresponderle, se le cerrará sola.
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!hayCambios || guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── Restablecer contraseña ──────────────────────────────────────────────── */

export function DialogoPassword({
  usuario,
  guardando,
  onCerrar,
  onRestablecer,
}: {
  usuario: UsuarioDelPanel | null;
  guardando: boolean;
  onCerrar: () => void;
  onRestablecer: (passwordNueva: string) => void;
}) {
  const [password, setPassword] = React.useState('');
  const [repetida, setRepetida] = React.useState('');

  React.useEffect(() => {
    setPassword('');
    setRepetida('');
  }, [usuario?.id]);

  if (!usuario) return null;

  const v = validarPassword(password, repetida, usuario.email);

  return (
    <Dialog open onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.valida) onRestablecer(password);
        }}
      >
        <DialogTitle>Restablecer la contraseña de {usuario.nombre}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              Su contraseña actual deja de servir en cuanto guardes. No hace falta la anterior:
              esto es un restablecimiento de administración y queda anotado en la bitácora con tu
              usuario.
            </DialogContentText>

            <CampoPassword
              valor={password}
              repetida={repetida}
              correo={usuario.email}
              etiqueta="Contraseña nueva"
              autoFocus
              onCambiar={(p, r) => {
                setPassword(p);
                setRepetida(r);
              }}
            />

            <Alert severity="warning">
              <AlertTitle>Su sesión abierta no se corta</AlertTitle>
              Si ya estaba dentro, sigue dentro hasta que su acceso caduque. Para dejar fuera a
              alguien ahora mismo hay que desactivar la cuenta, no cambiarle la contraseña.
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={!v.valida || guardando}>
            {guardando ? 'Guardando…' : 'Restablecer la contraseña'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
