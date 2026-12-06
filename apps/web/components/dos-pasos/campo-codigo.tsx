'use client';

import * as React from 'react';
import { TextField } from '@mui/material';
import { soloSeisNumeros } from '../../lib/dos-pasos';

/**
 * El campo de los 6 números de la aplicación (autenticador).
 *
 * Teclado numérico en el teléfono, `autocomplete="one-time-code"` para que iOS y Android ofrezcan el código que llega
 * por SMS o lo que el gestor de contraseñas sepa, y solo deja pasar dígitos: si pegan «123 456» o «123-456» queda
 * `123456`. Letra grande y separada: la directora de 60 años tiene que poder ver lo que escribió.
 */
export function CampoCodigo({
  valor,
  onCambiar,
  etiqueta = 'Los 6 números',
  ayuda,
  error,
  autoFocus,
  disabled,
  id = 'codigo-dos-pasos',
}: {
  valor: string;
  onCambiar: (nuevo: string) => void;
  etiqueta?: string;
  ayuda?: React.ReactNode;
  /** Texto del error: pinta el campo en rojo y lo dice debajo. */
  error?: string | null;
  autoFocus?: boolean;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <TextField
      id={id}
      name="codigo"
      label={etiqueta}
      value={valor}
      onChange={(e) => onCambiar(soloSeisNumeros(e.target.value))}
      error={Boolean(error)}
      helperText={error ?? ayuda}
      autoFocus={autoFocus}
      disabled={disabled}
      fullWidth
      inputProps={{
        inputMode: 'numeric',
        pattern: '[0-9]*',
        autoComplete: 'one-time-code',
        // Cabe «123 456» pegado con espacio; `soloSeisNumeros` deja los seis.
        maxLength: 8,
        spellCheck: false,
      }}
      sx={{
        // 44 px en escritorio (el techo del canon escolar) y 52 en el teléfono (el botón grande del tema): sin esto el
        // campo medía 45 y, con la letra grande de los números, subía la mediana de los controles de la pantalla.
        // El alto va en el <input> mismo. Al tacto el tema le pone `height: 20` con 12 px de relleno (`MuiOutlinedInput`,
        // `&:not(textarea)`), y aquí el relleno es 0: medía 20 px en el teléfono (capataz `objetivo-chico-movil`). La regla
        // táctil de abajo lleva un selector más específico que la del tema para que gane.
        '& input': {
          height: { xs: 52, md: 44 },
          '@media (pointer: coarse)': { '&:not(textarea)': { height: 52 } },
          boxSizing: 'border-box',
          paddingBlock: 0,
          fontFamily: 'var(--ae-fuente-mono)',
          fontSize: 'var(--ae-texto-xl)',
          fontWeight: 600,
          letterSpacing: '0.4em',
          // El espacio que deja el último número se compensa para que el texto quede al centro.
          paddingLeft: 'calc(0.4em + 14px)',
          textAlign: 'center',
        },
      }}
    />
  );
}
