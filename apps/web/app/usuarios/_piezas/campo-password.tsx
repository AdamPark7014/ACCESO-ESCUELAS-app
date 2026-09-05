'use client';

import * as React from 'react';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import { MINIMO_PASSWORD } from '../../../lib/api';

/**
 * Un campo de contraseña que se puede mirar, repetir y comprobar.
 *
 * ── Lo que sustituye ──
 *
 * `window.prompt('Nueva contraseña (mínimo 10 caracteres)')`. Cuatro problemas
 * de golpe: se teclea en claro delante de quien pase por detrás, no hay
 * repetición —una errata deja al usuario fuera de su cuenta y nadie se entera
 * hasta que intenta entrar—, no valida nada del lado del navegador (el mínimo
 * de diez lo dice el texto y lo comprueba el servidor con un 400), y varios
 * navegadores lo bloquean sin más en cuanto la pestaña pierde el foco.
 *
 * ── Lo que hace este ──
 *
 * Escribe oculto con opción de ver, exige repetirla, comprueba lo mismo que
 * `CrearUsuarioDto` antes de dejar enviar, y ofrece generar una segura. El
 * generador usa `crypto.getRandomValues` y no `Math.random`, que es
 * predecible; y deja la contraseña visible una sola vez, que es cuando hay que
 * copiarla para entregarla.
 */

export interface EstadoPassword {
  valor: string;
  repetida: string;
  /** `true` cuando las dos coinciden y cumplen el mínimo. */
  valida: boolean;
}

/** Sin i, l, 1, O, 0: se confunden al dictarla por teléfono o copiarla a mano. */
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789.-_@#';

export function generarPassword(largo = 16): string {
  const bytes = new Uint32Array(largo);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}

export function validarPassword(valor: string, repetida: string, correo?: string) {
  const suficiente = valor.length >= MINIMO_PASSWORD;
  const coinciden = valor.length > 0 && valor === repetida;
  // El correo como contraseña es el caso real: se teclea rápido y se olvida
  // rápido, y es lo primero que prueba cualquiera.
  const distintaDelCorreo = !correo || valor.toLowerCase() !== correo.toLowerCase().trim();
  return {
    suficiente,
    coinciden,
    distintaDelCorreo,
    valida: suficiente && coinciden && distintaDelCorreo,
  };
}

export function CampoPassword({
  valor,
  repetida,
  correo,
  onCambiar,
  etiqueta = 'Contraseña',
  autoFocus = false,
}: {
  valor: string;
  repetida: string;
  /** Para avisar de que la contraseña no puede ser el propio correo. */
  correo?: string;
  onCambiar: (valor: string, repetida: string) => void;
  etiqueta?: string;
  autoFocus?: boolean;
}) {
  const [visible, setVisible] = React.useState(false);
  const [tocado, setTocado] = React.useState(false);
  const v = validarPassword(valor, repetida, correo);

  function generar() {
    const nueva = generarPassword();
    // Se rellenan las dos y se destapa: si el administrador no puede leerla no
    // hay forma de que se la entregue a nadie.
    onCambiar(nueva, nueva);
    setVisible(true);
    setTocado(true);
  }

  return (
    <Stack spacing={1.5}>
      <TextField
        label={etiqueta}
        type={visible ? 'text' : 'password'}
        value={valor}
        autoFocus={autoFocus}
        autoComplete="new-password"
        onChange={(e) => onCambiar(e.target.value, repetida)}
        onBlur={() => setTocado(true)}
        error={tocado && valor.length > 0 && (!v.suficiente || !v.distintaDelCorreo)}
        fullWidth
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title={visible ? 'Ocultar' : 'Ver la contraseña'}>
                <IconButton
                  onClick={() => setVisible((x) => !x)}
                  edge="end"
                  aria-label={visible ? 'Ocultar la contraseña' : 'Ver la contraseña'}
                >
                  {visible ? <VisibilityOffIcon /> : <VisibilityIcon />}
                </IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        }}
      />

      <TextField
        label="Repite la contraseña"
        type={visible ? 'text' : 'password'}
        value={repetida}
        autoComplete="new-password"
        onChange={(e) => onCambiar(valor, e.target.value)}
        onBlur={() => setTocado(true)}
        error={tocado && repetida.length > 0 && !v.coinciden}
        helperText={tocado && repetida.length > 0 && !v.coinciden ? 'No coinciden.' : ' '}
        fullWidth
      />

      <Box>
        <Requisito cumplido={v.suficiente}>Al menos {MINIMO_PASSWORD} caracteres</Requisito>
        <Requisito cumplido={v.coinciden}>Las dos escrituras coinciden</Requisito>
        <Requisito cumplido={v.distintaDelCorreo}>Distinta del correo de la cuenta</Requisito>
      </Box>

      <Box>
        <Button size="small" startIcon={<AutorenewIcon />} onClick={generar}>
          Generar una segura
        </Button>
      </Box>
    </Stack>
  );
}

function Requisito({ cumplido, children }: { cumplido: boolean; children: React.ReactNode }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="center">
      <Box
        aria-hidden
        sx={{
          display: 'flex',
          fontSize: '1rem',
          color: cumplido ? 'var(--ae-exito)' : 'var(--ae-texto-tenue)',
        }}
      >
        {cumplido ? (
          <CheckCircleIcon fontSize="inherit" />
        ) : (
          <RadioButtonUncheckedIcon fontSize="inherit" />
        )}
      </Box>
      <Typography
        variant="caption"
        sx={{ color: cumplido ? 'var(--ae-texto-suave)' : 'var(--ae-texto-tenue)' }}
      >
        {children}
      </Typography>
    </Stack>
  );
}
